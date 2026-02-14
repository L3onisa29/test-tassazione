import { beforeEach, describe, expect, it, vi } from 'vitest'

const calculateStripeTaxForCartMock = vi.fn()

const payloadMock = {
  auth: vi.fn(),
  find: vi.fn(),
  findByID: vi.fn(),
  logger: {
    error: vi.fn(),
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
vi.mock('@/lib/tax/stripeTax', () => ({
  calculateStripeTaxForCart: (...args: unknown[]) => calculateStripeTaxForCartMock(...args),
}))

describe('/api/tax/quote route', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    vi.unstubAllEnvs()
    calculateStripeTaxForCartMock.mockResolvedValue({
      calculationId: 'taxcalc_mock_1',
      totalAmount: 12200,
      netAmount: 10000,
      taxAmount: 2200,
      taxRate: 22,
      taxBehavior: 'inclusive',
      isReverseCharge: false,
      customerCountry: 'IT',
      shippingCountry: 'IT',
      customerType: 'B2C',
      vatValidationStatus: 'not_checked',
      vatNumber: undefined,
      subtotalGross: 12200,
      subtotalNet: 10000,
      shippingGross: 0,
      shippingNet: 0,
      lineItems: [],
    })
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

    expect(json.customerType).toBe('B2C')
    expect(json.customerCountry).toBe('IT')
    expect(json.taxRate).toBe(22)
    expect(json.totalAmount).toBe(12200)
    expect(calculateStripeTaxForCartMock).toHaveBeenCalledTimes(1)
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
    expect(json.customerCountry).toBe('IT')
    expect(json.taxRate).toBe(22)
    expect(json.taxBehavior).toBe('inclusive')
  })

  it('returns full breakdown in production mode', async () => {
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
    expect(json.totalAmount).toBe(12200)
    expect(json.netAmount).toBe(10000)
    expect(json.taxAmount).toBe(2200)
    expect(json.taxRate).toBe(22)
  })
})
