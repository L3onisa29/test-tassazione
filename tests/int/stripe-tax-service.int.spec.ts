import { beforeEach, describe, expect, it, vi } from 'vitest'

import { calculateStripeTaxForCart } from '@/lib/tax/stripeTax'

const payloadMock = {
  find: vi.fn(),
  findByID: vi.fn(),
}

describe('stripeTax service (mock mode)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('MOCK_STRIPE_TAX', 'true')
  })

  it('returns inclusive VAT breakdown for B2C IT -> IT', async () => {
    payloadMock.find.mockResolvedValue({
      docs: [
        {
          id: 1,
          customerType: 'B2C',
          countryCode: 'IT',
          vatValidationStatus: 'not_checked',
        },
      ],
    })

    const result = await calculateStripeTaxForCart({
      payload: payloadMock as never,
      user: { id: 1 } as never,
      currency: 'EUR',
      items: [{ amount: 12200, quantity: 1 }],
      billingAddress: { country: 'IT' },
      shippingAddress: { country: 'IT' },
      shippingCostCents: 0,
    })

    expect(result.isReverseCharge).toBe(false)
    expect(result.taxBehavior).toBe('inclusive')
    expect(result.taxRegime).toBe('domestic')
    expect(result.totalAmount).toBe(12200)
    expect(result.taxAmount).toBe(2200)
    expect(result.netAmount).toBe(10000)
  })

  it('applies reverse charge for B2B intra-EU with valid VAT', async () => {
    payloadMock.find.mockResolvedValue({
      docs: [
        {
          id: 2,
          customerType: 'B2B',
          countryCode: 'DE',
          vatValidationStatus: 'valid',
          billingProfile: {
            vatValidationStatus: 'valid',
            vatNumber: '123456789',
            companyOffices: {
              main: {
                country: 'DE',
              },
            },
          },
        },
      ],
    })

    const result = await calculateStripeTaxForCart({
      payload: payloadMock as never,
      user: { id: 2 } as never,
      currency: 'EUR',
      items: [{ amount: 12200, quantity: 1 }],
      billingAddress: { country: 'DE' },
      shippingAddress: { country: 'DE' },
      shippingCostCents: 0,
    })

    expect(result.isReverseCharge).toBe(true)
    expect(result.taxRegime).toBe('reverse_charge')
    expect(result.taxBehavior).toBe('exclusive')
    expect(result.taxRate).toBe(0)
    expect(result.taxAmount).toBe(0)
    expect(result.totalAmount).toBe(10000)
  })

  it('returns net total (VAT removed) for extra-EU destination in mock mode', async () => {
    payloadMock.find.mockResolvedValue({
      docs: [
        {
          id: 3,
          customerType: 'B2C',
          countryCode: 'IT',
          vatValidationStatus: 'not_checked',
        },
      ],
    })

    const result = await calculateStripeTaxForCart({
      payload: payloadMock as never,
      user: { id: 3 } as never,
      currency: 'EUR',
      items: [{ amount: 12200, quantity: 1 }],
      billingAddress: { country: 'IT' },
      shippingAddress: { country: 'US' },
      shippingCostCents: 0,
    })

    expect(result.isReverseCharge).toBe(false)
    expect(result.taxBehavior).toBe('exclusive')
    expect(result.taxRegime).toBe('export')
    expect(result.taxRate).toBe(0)
    expect(result.taxAmount).toBe(0)
    expect(result.totalAmount).toBe(10000)
    expect(result.netAmount).toBe(10000)
  })

  it('blocks OSS if registration is missing (strict mode)', async () => {
    payloadMock.find.mockResolvedValue({
      docs: [
        {
          id: 4,
          customerType: 'B2C',
          countryCode: 'IT',
          vatValidationStatus: 'not_checked',
        },
      ],
    })

    await expect(
      calculateStripeTaxForCart({
        payload: payloadMock as never,
        user: { id: 4 } as never,
        currency: 'EUR',
        items: [{ amount: 12200, quantity: 1 }],
        billingAddress: { country: 'IT' },
        shippingAddress: { country: 'FR' },
        shippingCostCents: 0,
        stripe: {
          tax: {
            registrations: {
              list: vi.fn().mockResolvedValue({
                data: [],
                has_more: false,
              }),
            },
          },
        } as never,
      }),
    ).rejects.toThrow('Tax registration missing for OSS destination FR.')
  })
})
