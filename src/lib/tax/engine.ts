export const ITALY_COUNTRY_CODE = 'IT'
export const STANDARD_ITALIAN_VAT_RATE = 22

/** Paesi UE (codici ISO 2 lettere). Per export fuori UE non si applica IVA italiana. */
const EU_COUNTRY_CODES = new Set([
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
])

export type CustomerType = 'B2B' | 'B2C'
export type VatValidationStatus = 'valid' | 'invalid' | 'not_checked' | 'error'

export type TaxReasonCode =
  | 'NON_ITALIAN_B2B_SHIPPING_ABROAD_NO_VAT'
  | 'EXPORT_OUTSIDE_EU_NO_VAT'
  | 'VAT_INVALID_DOWNGRADED_TO_B2C'
  | 'STANDARD_ITALIAN_VAT_22'

export type ComputeTaxDecisionInput = {
  customerType: CustomerType
  customerCountry: string
  shippingCountry: string
  vatValidationStatus: VatValidationStatus
  /** Importo carrello IVA inclusa (usato quando catalogPricesAre = 'gross') */
  catalogSubtotalGross?: number
  /** Importo carrello IVA esclusa (usato quando catalogPricesAre = 'net', l'IVA viene aggiunta) */
  catalogSubtotalNet?: number
  /** Quando entrambi sono forniti (es. da carrello con priceIncludesVat per item), usati direttamente */
  subtotalNet?: number
  subtotalGross?: number
  shippingGross?: number
  shippingNet?: number
}

export type ComputeTaxDecisionOutput = {
  isVatExempt: boolean
  vatRate: number
  reasonCode: TaxReasonCode
  resolvedCustomerType: CustomerType
  subtotalGross: number
  subtotalNet: number
  shippingGross: number
  shippingNet: number
  taxAmount: number
  total: number
}

const normalizeCountryCode = (countryCode?: string | null): string => {
  return (countryCode || '').trim().toUpperCase()
}

const roundMoney = (value: number): number => {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Math.round(value)
}

const grossToNetAt22 = (gross: number): number => {
  return roundMoney((gross * 100) / 122)
}

const netToGrossAt22 = (net: number): number => {
  return roundMoney((net * 122) / 100)
}

export const computeTaxDecision = (input: ComputeTaxDecisionInput): ComputeTaxDecisionOutput => {
  const customerCountry = normalizeCountryCode(input.customerCountry)
  const shippingCountry = normalizeCountryCode(input.shippingCountry)

  const downgradedToB2C = input.customerType === 'B2B' && input.vatValidationStatus !== 'valid'
  const resolvedCustomerType: CustomerType = downgradedToB2C ? 'B2C' : input.customerType

  const isExportOutsideEU =
    customerCountry !== '' &&
    shippingCountry !== '' &&
    !EU_COUNTRY_CODES.has(customerCountry) &&
    !EU_COUNTRY_CODES.has(shippingCountry)

  const isB2BAbroad =
    resolvedCustomerType === 'B2B' &&
    customerCountry !== '' &&
    customerCountry !== ITALY_COUNTRY_CODE &&
    shippingCountry !== '' &&
    shippingCountry !== ITALY_COUNTRY_CODE

  const isVatExempt = isExportOutsideEU || isB2BAbroad

  const vatRate = isVatExempt ? 0 : STANDARD_ITALIAN_VAT_RATE

  let subtotalGross: number
  let subtotalNet: number
  let shippingGross: number
  let shippingNet: number

  if (
    typeof input.subtotalNet === 'number' &&
    typeof input.subtotalGross === 'number' &&
    input.subtotalNet >= 0 &&
    input.subtotalGross >= 0
  ) {
    subtotalNet = roundMoney(input.subtotalNet)
    subtotalGross = roundMoney(input.subtotalGross)
    shippingNet = roundMoney(input.shippingNet ?? 0)
    shippingGross = roundMoney(input.shippingGross ?? 0)
  } else if (typeof input.catalogSubtotalNet === 'number' && input.catalogSubtotalNet >= 0) {
    subtotalNet = roundMoney(input.catalogSubtotalNet)
    subtotalGross = vatRate > 0 ? netToGrossAt22(subtotalNet) : subtotalNet
    shippingNet = roundMoney(input.shippingNet ?? 0)
    shippingGross = vatRate > 0 ? netToGrossAt22(shippingNet) : shippingNet
  } else {
    subtotalGross = roundMoney(input.catalogSubtotalGross ?? 0)
    shippingGross = roundMoney(input.shippingGross ?? 0)
    subtotalNet = grossToNetAt22(subtotalGross)
    shippingNet = grossToNetAt22(shippingGross)
  }

  let total = subtotalGross + shippingGross
  let taxAmount = total - (subtotalNet + shippingNet)

  if (isVatExempt) {
    total = subtotalNet + shippingNet
    taxAmount = 0
  }

  const reasonCode: TaxReasonCode = isVatExempt
    ? isExportOutsideEU
      ? 'EXPORT_OUTSIDE_EU_NO_VAT'
      : 'NON_ITALIAN_B2B_SHIPPING_ABROAD_NO_VAT'
    : downgradedToB2C
      ? 'VAT_INVALID_DOWNGRADED_TO_B2C'
      : 'STANDARD_ITALIAN_VAT_22'

  return {
    isVatExempt,
    vatRate,
    reasonCode,
    resolvedCustomerType,
    subtotalGross,
    subtotalNet,
    shippingGross,
    shippingNet,
    taxAmount,
    total,
  }
}
