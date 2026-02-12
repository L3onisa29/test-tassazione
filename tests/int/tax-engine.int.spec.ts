import { describe, expect, it } from 'vitest'

import { computeTaxDecision } from '@/lib/tax/engine'

const subtotalGross = 12200

describe('tax engine', () => {
  it('applies VAT 22 for private IT shipping IT', () => {
    const result = computeTaxDecision({
      customerType: 'B2C',
      customerCountry: 'IT',
      shippingCountry: 'IT',
      vatValidationStatus: 'not_checked',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(22)
    expect(result.total).toBe(subtotalGross)
    expect(result.taxAmount).toBe(2200)
  })

  it('applies VAT 22 for private IT shipping abroad', () => {
    const result = computeTaxDecision({
      customerType: 'B2C',
      customerCountry: 'IT',
      shippingCountry: 'FR',
      vatValidationStatus: 'not_checked',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(22)
    expect(result.total).toBe(subtotalGross)
  })

  it('applies VAT 22 for company IT shipping IT', () => {
    const result = computeTaxDecision({
      customerType: 'B2B',
      customerCountry: 'IT',
      shippingCountry: 'IT',
      vatValidationStatus: 'valid',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(22)
    expect(result.total).toBe(subtotalGross)
  })

  it('applies VAT 22 for company IT shipping abroad', () => {
    const result = computeTaxDecision({
      customerType: 'B2B',
      customerCountry: 'IT',
      shippingCountry: 'DE',
      vatValidationStatus: 'valid',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(22)
    expect(result.total).toBe(subtotalGross)
  })

  it('applies VAT 22 for private foreign shipping IT', () => {
    const result = computeTaxDecision({
      customerType: 'B2C',
      customerCountry: 'FR',
      shippingCountry: 'IT',
      vatValidationStatus: 'not_checked',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(22)
    expect(result.total).toBe(subtotalGross)
  })

  it('applies VAT 22 for private foreign shipping foreign', () => {
    const result = computeTaxDecision({
      customerType: 'B2C',
      customerCountry: 'FR',
      shippingCountry: 'DE',
      vatValidationStatus: 'not_checked',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(22)
    expect(result.total).toBe(subtotalGross)
  })

  it('applies VAT 22 for foreign company shipping IT', () => {
    const result = computeTaxDecision({
      customerType: 'B2B',
      customerCountry: 'FR',
      shippingCountry: 'IT',
      vatValidationStatus: 'valid',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(22)
    expect(result.total).toBe(subtotalGross)
  })

  it('applies NO VAT for foreign company shipping foreign', () => {
    const result = computeTaxDecision({
      customerType: 'B2B',
      customerCountry: 'FR',
      shippingCountry: 'DE',
      vatValidationStatus: 'valid',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(0)
    expect(result.isVatExempt).toBe(true)
    expect(result.total).toBe(10000)
    expect(result.taxAmount).toBe(0)
    expect(result.reasonCode).toBe('NON_ITALIAN_B2B_SHIPPING_ABROAD_NO_VAT')
  })

  it('applies NO VAT for export outside EU (B2C US)', () => {
    const result = computeTaxDecision({
      customerType: 'B2C',
      customerCountry: 'US',
      shippingCountry: 'US',
      vatValidationStatus: 'not_checked',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(0)
    expect(result.isVatExempt).toBe(true)
    expect(result.total).toBe(10000)
    expect(result.taxAmount).toBe(0)
    expect(result.reasonCode).toBe('EXPORT_OUTSIDE_EU_NO_VAT')
  })

  it('applies NO VAT for export outside EU (B2B US)', () => {
    const result = computeTaxDecision({
      customerType: 'B2B',
      customerCountry: 'US',
      shippingCountry: 'US',
      vatValidationStatus: 'valid',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(0)
    expect(result.isVatExempt).toBe(true)
    expect(result.reasonCode).toBe('EXPORT_OUTSIDE_EU_NO_VAT')
  })

  it('downgrades invalid B2B VAT to B2C', () => {
    const result = computeTaxDecision({
      customerType: 'B2B',
      customerCountry: 'FR',
      shippingCountry: 'DE',
      vatValidationStatus: 'invalid',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.resolvedCustomerType).toBe('B2C')
    expect(result.vatRate).toBe(22)
    expect(result.reasonCode).toBe('VAT_INVALID_DOWNGRADED_TO_B2C')
  })
})
