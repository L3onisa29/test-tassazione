import { describe, expect, it, vi } from 'vitest'

import { calculateAndStoreTaxDecision } from '@/payments/taxPersistence'

describe('taxPersistence', () => {
  it('stores v2 decision and returns resolved tax context plus fiscal snapshot', async () => {
    const payloadMock = {
      find: vi.fn().mockResolvedValue({
        docs: [
          {
            id: 12,
            user: 99,
            customerType: 'B2B',
            countryCode: 'IT',
            vatValidationStatus: 'invalid',
            vatNumber: 'FR123',
            legalName: 'Acme FR',
            billingProfile: {
              legalName: 'Acme FR',
              vatNumber: 'FR123',
              vatValidationStatus: 'invalid',
              fiscalCode: 'CF-1',
              pec: 'pec@example.test',
              sdiCode: 'SDI1',
              companyOffices: {
                main: {
                  country: 'FR',
                  city: 'Paris',
                },
                legal: {
                  country: 'FR',
                },
                operational: {
                  country: 'DE',
                },
              },
            },
          },
        ],
      }),
      create: vi.fn().mockResolvedValue({ id: 501 }),
    }

    const result = await calculateAndStoreTaxDecision({
      payload: payloadMock as any,
      user: { id: 99 } as any,
      billingAddress: { country: 'IT' },
      shippingAddress: { country: 'DE' },
      subtotalNet: 10000,
      subtotalGross: 12200,
    })

    expect(result.taxDecisionDoc.id).toBe(501)
    expect(result.resolvedTaxContext.customerType).toBe('B2B')
    expect(result.resolvedTaxContext.customerCountry).toBe('FR')
    expect(result.resolvedTaxContext.shippingCountry).toBe('DE')
    expect(result.resolvedTaxContext.vatRate).toBe(0)
    expect(result.resolvedTaxContext.reasonCode).toBe('FOREIGN_COMPANY_SHIPPING_ABROAD_NO_VAT')
    expect(result.fiscalSnapshot.vatNumber).toBe('FR123')

    expect(payloadMock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'tax-decisions',
        data: expect.objectContaining({
          decisionVersion: 'v2',
          customerCountry: 'FR',
          shippingCountry: 'DE',
          vatRate: 0,
        }),
      }),
    )
  })
})
