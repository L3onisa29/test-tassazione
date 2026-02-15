import { isEUCountry } from '@/lib/tax/euCountries'
import type { VatValidationStatus } from '@/lib/tax/engine'

export type TaxRegime = 'domestic' | 'oss' | 'reverse_charge' | 'export'

export type TaxClassificationInput = {
  customerCountry?: string | null
  shippingCountry?: string | null
  customerType: 'B2B' | 'B2C'
  vatValidationStatus: VatValidationStatus
  vatNumber?: string | null
}

export type TaxClassificationResult = {
  regime: TaxRegime
  customerCountry: string
  shippingCountry: string
  isCompany: boolean
  vatValidationStatus: VatValidationStatus
  vatNumberNormalized?: string
}

const normalizeCountry = (value?: string | null): string => (value || '').trim().toUpperCase()

export const normalizeVatNumber = (value?: string | null): string | undefined => {
  if (!value) return undefined
  const normalized = value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  return normalized || undefined
}

export const classifyTransaction = (input: TaxClassificationInput): TaxClassificationResult => {
  const customerCountry = normalizeCountry(input.customerCountry)
  const shippingCountry = normalizeCountry(input.shippingCountry)
  const isCompany = input.customerType === 'B2B'
  const vatNumberNormalized = normalizeVatNumber(input.vatNumber)

  if (!shippingCountry || !isEUCountry(shippingCountry)) {
    return {
      regime: 'export',
      customerCountry,
      shippingCountry,
      isCompany,
      vatValidationStatus: input.vatValidationStatus,
      vatNumberNormalized,
    }
  }

  if (
    isCompany &&
    shippingCountry !== 'IT' &&
    input.vatValidationStatus === 'valid' &&
    Boolean(vatNumberNormalized)
  ) {
    return {
      regime: 'reverse_charge',
      customerCountry,
      shippingCountry,
      isCompany,
      vatValidationStatus: input.vatValidationStatus,
      vatNumberNormalized,
    }
  }

  if (shippingCountry === 'IT') {
    return {
      regime: 'domestic',
      customerCountry,
      shippingCountry,
      isCompany,
      vatValidationStatus: input.vatValidationStatus,
      vatNumberNormalized,
    }
  }

  return {
    regime: 'oss',
    customerCountry,
    shippingCountry,
    isCompany,
    vatValidationStatus: input.vatValidationStatus,
    vatNumberNormalized,
  }
}
