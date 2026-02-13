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
      shippingCountry: 'US',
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
      shippingCountry: 'US',
      vatValidationStatus: 'valid',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(22)
    expect(result.total).toBe(subtotalGross)
  })

  it('applies VAT 22 for private foreign shipping IT', () => {
    const result = computeTaxDecision({
      customerType: 'B2C',
      customerCountry: 'US',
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
      customerCountry: 'US',
      shippingCountry: 'CA',
      vatValidationStatus: 'not_checked',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(22)
    expect(result.total).toBe(subtotalGross)
  })

  it('applies VAT 22 for foreign company shipping IT', () => {
    const result = computeTaxDecision({
      customerType: 'B2B',
      customerCountry: 'US',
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
      customerCountry: 'US',
      shippingCountry: 'CA',
      vatValidationStatus: 'valid',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(0)
    expect(result.isVatExempt).toBe(true)
    expect(result.total).toBe(10000)
    expect(result.taxAmount).toBe(0)
    expect(result.reasonCode).toBe('FOREIGN_COMPANY_SHIPPING_ABROAD_NO_VAT')
  })

  it('keeps NO VAT for foreign company shipping foreign even when VAT status is invalid', () => {
    const result = computeTaxDecision({
      customerType: 'B2B',
      customerCountry: 'US',
      shippingCountry: 'CA',
      vatValidationStatus: 'invalid',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(0)
    expect(result.isVatExempt).toBe(true)
    expect(result.total).toBe(10000)
    expect(result.taxAmount).toBe(0)
    expect(result.reasonCode).toBe('FOREIGN_COMPANY_SHIPPING_ABROAD_NO_VAT')
  })

  it('keeps NO VAT for foreign company shipping foreign when VAT status is not checked', () => {
    const result = computeTaxDecision({
      customerType: 'B2B',
      customerCountry: 'US',
      shippingCountry: 'CA',
      vatValidationStatus: 'not_checked',
      catalogSubtotalGross: subtotalGross,
    })

    expect(result.vatRate).toBe(0)
    expect(result.isVatExempt).toBe(true)
    expect(result.reasonCode).toBe('FOREIGN_COMPANY_SHIPPING_ABROAD_NO_VAT')
  })
})
