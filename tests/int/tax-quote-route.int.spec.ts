import { beforeEach, describe, expect, it, vi } from 'vitest'

const payloadMock = {
  auth: vi.fn(),
  find: vi.fn(),
  findByID: vi.fn(),
  logger: {
    warn: vi.fn(),
  },
}

vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
}))
vi.mock('payload', () => ({
  getPayload: vi.fn(async () => payloadMock),
}))

describe('/api/tax/quote route', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    vi.unstubAllEnvs()
  })

  it('derives customerType and customerCountry from authenticated customer profile', async () => {
    payloadMock.auth.mockResolvedValue({ user: { id: 7 } })
    payloadMock.find.mockResolvedValue({
      docs: [
        {
          id: 10,
          user: 7,
          customerType: 'B2B',
          countryCode: 'IT',
          vatValidationStatus: 'invalid',
          billingProfile: {
            vatValidationStatus: 'invalid',
            companyOffices: {
              main: {
                country: 'FR',
              },
            },
          },
        },
      ],
    })

    const { POST } = await import('@/app/api/tax/quote/route')
    const response = await POST(
      new Request('http://localhost/api/tax/quote', {
        method: 'POST',
        body: JSON.stringify({
          customerType: 'B2C',
          customerCountry: 'IT',
          shippingCountry: 'DE',
          subtotalGross: 12200,
        }),
      }),
    )

    const json = (await response.json()) as Record<string, unknown>

    expect(json.customerType).toBe('B2B')
    expect(json.customerCountry).toBe('FR')
    expect(json.vatRate).toBe(0)
    expect(Object.prototype.hasOwnProperty.call(json, 'isB2BBlocked')).toBe(false)
    expect(payloadMock.find).toHaveBeenCalledWith(
      expect.objectContaining({
        overrideAccess: false,
        user: expect.objectContaining({ id: 7 }),
      }),
    )
  })

  it('uses billing country for B2C and keeps VAT 22', async () => {
    payloadMock.auth.mockResolvedValue({ user: { id: 7 } })
    payloadMock.find.mockResolvedValue({
      docs: [
        {
          id: 10,
          user: 7,
          customerType: 'B2C',
          countryCode: 'FR',
          vatValidationStatus: 'not_checked',
          billingProfile: {
            companyOffices: {
              main: {
                country: 'FR',
              },
            },
          },
        },
      ],
    })

    const { POST } = await import('@/app/api/tax/quote/route')
    const response = await POST(
      new Request('http://localhost/api/tax/quote', {
        method: 'POST',
        body: JSON.stringify({
          customerCountry: 'US',
          shippingCountry: 'CA',
          subtotalGross: 12200,
        }),
      }),
    )

    const json = (await response.json()) as Record<string, unknown>

    expect(json.customerType).toBe('B2C')
    expect(json.customerCountry).toBe('US')
    expect(json.vatRate).toBe(22)
  })

  it('returns only total in production mode', async () => {
    vi.stubEnv('NODE_ENV', 'production')

    payloadMock.auth.mockResolvedValue({ user: null })
    payloadMock.find.mockResolvedValue({ docs: [] })

    const { POST } = await import('@/app/api/tax/quote/route')
    const response = await POST(
      new Request('http://localhost/api/tax/quote', {
        method: 'POST',
        body: JSON.stringify({
          customerCountry: 'IT',
          shippingCountry: 'IT',
          subtotalGross: 12200,
        }),
      }),
    )

    const json = (await response.json()) as Record<string, unknown>

    expect(json.total).toBe(12200)
    expect(Object.prototype.hasOwnProperty.call(json, 'vatRate')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(json, 'taxAmount')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(json, 'reasonCode')).toBe(false)
  })
})
