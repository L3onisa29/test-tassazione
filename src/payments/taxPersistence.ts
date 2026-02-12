import { taxConfig } from '@/lib/tax/config'
import { getCustomerTaxContext } from '@/lib/tax/context'
import { computeTaxDecision } from '@/lib/tax/engine'
import type { Payload, TypedUser } from 'payload'

type AddressLike = {
  country?: string | null
}

export const calculateAndStoreTaxDecision = async (args: {
  payload: Payload
  user?: TypedUser | null
  billingAddress?: AddressLike
  shippingAddress?: AddressLike
  /** Totale carrello (gross o net a seconda di taxConfig.catalogPricesAre) - usato come fallback */
  catalogSubtotal?: number
  /** Quando forniti (es. da computeCartTaxTotals), hanno priorità su catalogSubtotal */
  subtotalNet?: number
  subtotalGross?: number
  shippingGross?: number
  shippingNet?: number
}) => {
  const addressCustomerCountry = (args.billingAddress?.country || '').trim().toUpperCase()
  const shippingCountry = (args.shippingAddress?.country || args.billingAddress?.country || '')
    .trim()
    .toUpperCase()

  const customerContext = await getCustomerTaxContext({
    payload: args.payload,
    user: args.user,
    fallbackCountry: args.billingAddress?.country,
  })

  const taxInput =
    typeof args.subtotalNet === 'number' && typeof args.subtotalGross === 'number'
      ? { subtotalNet: args.subtotalNet, subtotalGross: args.subtotalGross }
      : taxConfig.catalogPricesAre === 'net'
        ? { catalogSubtotalNet: args.catalogSubtotal ?? 0, shippingNet: args.shippingNet }
        : { catalogSubtotalGross: args.catalogSubtotal ?? 0, shippingGross: args.shippingGross }

  const addressCountriesProvided = addressCustomerCountry !== '' && shippingCountry !== ''
  const customerCountry = addressCountriesProvided
    ? addressCustomerCountry
    : customerContext.customerCountry

  const taxDecision = computeTaxDecision({
    customerType: customerContext.customerType,
    customerCountry,
    shippingCountry,
    vatValidationStatus: customerContext.vatValidationStatus,
    ...taxInput,
  })

  const taxDecisionDoc = await args.payload.create({
    collection: 'tax-decisions',
    data: {
      customerType: customerContext.customerType,
      customerCountry,
      shippingCountry,
      vatValidationStatus: customerContext.vatValidationStatus,
      vatRate: taxDecision.vatRate,
      reasonCode: taxDecision.reasonCode,
      decisionVersion: 'v1',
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

  return {
    customerContext,
    taxDecision,
    taxDecisionDoc,
  }
}
