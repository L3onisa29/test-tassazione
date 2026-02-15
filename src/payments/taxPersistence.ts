import { getCustomerTaxContext } from '@/lib/tax/context'
import { computeTaxDecision } from '@/lib/tax/engine'
import { classifyTransaction } from '@/lib/tax/regimes'
import type { Payload, TypedUser } from 'payload'

type AddressLike = {
  country?: string | null
}

type FiscalSnapshot = {
  customerType: 'B2B' | 'B2C'
  vatValidationStatus: 'valid' | 'invalid' | 'not_checked' | 'error'
  customerCountry: string
  shippingCountry: string
  vatNumber?: string
  fiscalCode?: string
  pec?: string
  sdiCode?: string
}

const normalizeCountryCode = (countryCode?: string | null): string => (countryCode || '').trim().toUpperCase()

export const calculateAndStoreTaxDecision = async (args: {
  payload: Payload
  user?: TypedUser | null
  billingAddress?: AddressLike
  shippingAddress?: AddressLike
  /** Totale carrello lordo (IVA inclusa) - usato come fallback */
  catalogSubtotal?: number
  /** Quando forniti (es. da computeCartTaxTotals), hanno priorità su catalogSubtotal */
  subtotalNet?: number
  subtotalGross?: number
  shippingGross?: number
  shippingNet?: number
}) => {
  const addressCustomerCountry = normalizeCountryCode(args.billingAddress?.country)
  const shippingCountry = normalizeCountryCode(
    args.shippingAddress?.country || args.billingAddress?.country,
  )

  const customerContext = await getCustomerTaxContext({
    payload: args.payload,
    user: args.user,
    fallbackCountry: args.billingAddress?.country,
  })

  const taxInput =
    typeof args.subtotalNet === 'number' && typeof args.subtotalGross === 'number'
      ? { subtotalNet: args.subtotalNet, subtotalGross: args.subtotalGross }
      : { catalogSubtotalGross: args.catalogSubtotal ?? 0, shippingGross: args.shippingGross }

  const customerCountry =
    customerContext.customerType === 'B2C'
      ? addressCustomerCountry || customerContext.customerCountry
      : customerContext.customerCountry || addressCustomerCountry

  const taxDecision = computeTaxDecision({
    customerType: customerContext.customerType,
    customerCountry,
    shippingCountry,
    vatValidationStatus: customerContext.vatValidationStatus,
    ...taxInput,
  })
  const classification = classifyTransaction({
    customerCountry,
    shippingCountry,
    customerType: customerContext.customerType,
    vatValidationStatus: customerContext.vatValidationStatus,
    vatNumber: customerContext.vatNumber,
  })

  const taxDecisionDoc = await args.payload.create({
    collection: 'tax-decisions',
    data: {
      customerType: customerContext.customerType,
      customerCountry,
      shippingCountry,
      taxRegime: classification.regime,
      vatValidationStatus: customerContext.vatValidationStatus,
      vatRate: taxDecision.vatRate,
      reasonCode: taxDecision.reasonCode,
      decisionVersion: 'v2',
      customerProfile: customerContext.customerProfileID,
      resolvedCustomerType: taxDecision.resolvedCustomerType,
      isVatExempt: taxDecision.isVatExempt,
      subtotalGross: taxDecision.subtotalGross,
      subtotalNet: taxDecision.subtotalNet,
      shippingGross: taxDecision.shippingGross,
      shippingNet: taxDecision.shippingNet,
      taxAmount: taxDecision.taxAmount,
      total: taxDecision.total,
    },
  })

  const resolvedTaxContext = {
    customerType: taxDecision.resolvedCustomerType,
    taxRegime: classification.regime,
    customerCountry,
    shippingCountry,
    vatValidationStatus: customerContext.vatValidationStatus,
    vatRate: taxDecision.vatRate,
    reasonCode: taxDecision.reasonCode,
    subtotalGross: taxDecision.subtotalGross,
    subtotalNet: taxDecision.subtotalNet,
    shippingGross: taxDecision.shippingGross,
    shippingNet: taxDecision.shippingNet,
    taxAmount: taxDecision.taxAmount,
    total: taxDecision.total,
  }

  const fiscalSnapshot: FiscalSnapshot = {
    customerType: taxDecision.resolvedCustomerType,
    vatValidationStatus: customerContext.vatValidationStatus,
    customerCountry,
    shippingCountry,
    vatNumber: customerContext.vatNumber,
    fiscalCode: customerContext.fiscalCode,
    pec: customerContext.pec,
    sdiCode: customerContext.sdiCode,
  }

  return {
    customerContext,
    taxDecision,
    taxDecisionDoc,
    resolvedTaxContext,
    fiscalSnapshot,
  }
}
