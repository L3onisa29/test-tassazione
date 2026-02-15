import { db } from '@/db/client'
import { taxTransactions } from '@/db/schema/taxTransactions'
import { randomUUID } from 'crypto'
import type Stripe from 'stripe'

const safeString = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed || undefined
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }
  return undefined
}

const safeNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}

const parseJSON = (value: unknown): Record<string, unknown> | undefined => {
  if (!value || typeof value !== 'string') return undefined
  try {
    const parsed = JSON.parse(value)
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>
    return undefined
  } catch {
    return undefined
  }
}

const toISODate = (unixSeconds?: number | null): string | undefined => {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) return undefined
  return new Date(unixSeconds * 1000).toISOString()
}

export const writeSucceededPaymentTaxRecord = async (args: {
  paymentIntent: Stripe.PaymentIntent
  transaction?: Record<string, any>
}): Promise<void> => {
  const taxContext = (args.transaction?.taxContext || {}) as Record<string, unknown>
  const fiscalSnapshot = (args.transaction?.fiscalSnapshot || {}) as Record<string, unknown>
  const metadata = args.paymentIntent.metadata || {}

  const taxRegime =
    safeString(metadata.tax_regime) ||
    safeString(taxContext.taxRegime) ||
    (taxContext.isReverseCharge === true ? 'reverse_charge' : 'domestic')

  const vatValidationResponse = parseJSON(metadata.vat_validation_response)
  const classificationSnapshot = parseJSON(metadata.tax_classification)

  await db.insert(taxTransactions).values({
    id: randomUUID(),
    stripePaymentIntentID: args.paymentIntent.id,
    stripeChargeID: safeString(args.paymentIntent.latest_charge),
    eventType: 'payment_succeeded',
    taxRegime,
    customerCountry: safeString(metadata.customer_country) || safeString(taxContext.customerCountry),
    customerVatID: safeString(metadata.vat_number) || safeString(fiscalSnapshot.vatNumber),
    isB2B: safeString(taxContext.customerType) === 'B2B',
    subtotalAmountCents: safeNumber(taxContext.subtotalNet || taxContext.subtotalGross),
    taxAmountCents: safeNumber(taxContext.taxAmount),
    totalAmountCents: safeNumber(taxContext.total || args.paymentIntent.amount),
    taxRatePercent: safeNumber(taxContext.vatRate),
    taxCode: safeString(metadata.tax_code_summary),
    ossCountryCode: taxRegime === 'oss' ? safeString(metadata.shipping_country) : undefined,
    vatValidatedAt: safeString(metadata.vat_validated_at),
    vatValidationProvider: safeString(metadata.vat_validation_provider),
    vatValidationStatus:
      safeString(metadata.vat_validation_status) || safeString(taxContext.vatValidationStatus),
    vatValidationResponse: vatValidationResponse ? JSON.stringify(vatValidationResponse) : undefined,
    classificationSnapshot: classificationSnapshot ? JSON.stringify(classificationSnapshot) : undefined,
    stripeCreatedAt: toISODate(args.paymentIntent.created),
    createdAt: new Date().toISOString(),
  })
}

export const writeRefundTaxRecord = async (args: {
  refund: Stripe.Refund
  paymentIntentID?: string
  taxRegime?: string
  taxAmountRefundedCents?: number
  customerCountry?: string
}): Promise<void> => {
  if (!args.paymentIntentID) return

  await db.insert(taxTransactions).values({
    id: randomUUID(),
    stripePaymentIntentID: args.paymentIntentID,
    stripeChargeID: safeString(args.refund.charge),
    stripeRefundID: args.refund.id,
    eventType: 'refund',
    taxRegime: args.taxRegime || 'domestic',
    customerCountry: args.customerCountry,
    subtotalAmountCents: 0,
    taxAmountCents: Math.max(0, Math.round(args.taxAmountRefundedCents || 0)) * -1,
    totalAmountCents: args.refund.amount * -1,
    taxRatePercent: 0,
    createdAt: new Date().toISOString(),
    stripeCreatedAt: toISODate(args.refund.created),
  })
}
