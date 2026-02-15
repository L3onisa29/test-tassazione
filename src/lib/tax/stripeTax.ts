import { getCustomerTaxContext, type CustomerTaxContext } from '@/lib/tax/context'
import { isEUCountry } from '@/lib/tax/euCountries'
import { STANDARD_ITALIAN_VAT_RATE } from '@/lib/tax/engine'
import { verifyOSSRegistration, type OSSRegistrationStatus } from '@/lib/tax/ossRegistrations'
import {
  classifyTransaction,
  normalizeVatNumber,
  type TaxClassificationResult,
  type TaxRegime,
} from '@/lib/tax/regimes'
import type { Payload, TypedUser } from 'payload'
import Stripe from 'stripe'

export const DEFAULT_STRIPE_TAX_CODE = 'txcd_99999999'
const ITALY_COUNTRY_CODE = 'IT'

type AddressLike = {
  line1?: string | null
  line2?: string | null
  city?: string | null
  state?: string | null
  postal_code?: string | null
  postalCode?: string | null
  country?: string | null
}

type CartItemLike = {
  id?: string | number | null
  product?: { id?: number | string | null; taxCode?: string | null } | number | string | null
  variant?: { id?: number | string | null; taxCode?: string | null } | number | string | null
  quantity?: number | null
  unitAmount?: number | null
  amount?: number | null
  taxCode?: string | null
  reference?: string | null
}

type ResolvedLineItem = {
  amountGross: number
  amountNet: number
  quantity: number
  reference: string
  taxCode: string
}

export type StripeTaxCalculationOutput = {
  calculationId: string
  totalAmount: number
  netAmount: number
  taxAmount: number
  taxRate: number
  taxBehavior: 'exclusive' | 'inclusive'
  isReverseCharge: boolean
  taxRegime: TaxRegime
  classification: TaxClassificationResult
  ossRegistrationStatus: OSSRegistrationStatus
  customerCountry: string
  shippingCountry: string
  customerType: 'B2B' | 'B2C'
  vatValidationStatus: 'valid' | 'invalid' | 'not_checked' | 'error'
  vatNumber?: string
  legalName?: string
  fiscalCode?: string
  pec?: string
  sdiCode?: string
  subtotalGross: number
  subtotalNet: number
  shippingGross: number
  shippingNet: number
  lineItems: Stripe.Tax.CalculationCreateParams.LineItem[]
}

export type StripeTaxCalculationArgs = {
  payload: Payload
  stripe?: Stripe
  user?: TypedUser | null
  items: CartItemLike[]
  currency: string
  shippingAddress?: AddressLike
  billingAddress?: AddressLike
  shippingCostCents?: number
  defaultTaxCode?: string
}

const roundMoney = (value: number): number => (Number.isFinite(value) ? Math.round(value) : 0)
const normalizeCountryCode = (value?: string | null): string => (value || '').trim().toUpperCase()
const normalizeText = (value?: string | null): string | undefined => {
  const normalized = (value || '').trim()
  return normalized || undefined
}

const grossToNetAtDefaultRate = (gross: number): number => {
  return roundMoney((gross * 100) / (100 + STANDARD_ITALIAN_VAT_RATE))
}

const resolveEntityID = (value: unknown): string | number | null => {
  if (value && typeof value === 'object' && 'id' in value) {
    return ((value as { id?: string | number | null }).id ?? null) as string | number | null
  }

  if (typeof value === 'string' || typeof value === 'number') {
    return value
  }

  return null
}

const parseNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return undefined
}

const buildReference = (item: CartItemLike, index: number): string => {
  const explicitReference = normalizeText(item.reference ? String(item.reference) : undefined)
  if (explicitReference) return explicitReference

  const itemID = item.id ? String(item.id) : undefined
  if (itemID) return itemID

  const variantID = resolveEntityID(item.variant)
  if (variantID !== null) return `variant-${String(variantID)}-${index}`

  const productID = resolveEntityID(item.product)
  if (productID !== null) return `product-${String(productID)}-${index}`

  return `line-${index + 1}`
}

const normalizeTaxCode = (value?: string | null): string | undefined => {
  const normalized = (value || '').trim()
  if (!normalized) return undefined
  return normalized
}

const formatEuVatID = (customerCountry: string, vatNumber?: string): string | undefined => {
  const normalizedVat = normalizeVatNumber(vatNumber)
  if (!normalizedVat) return undefined

  if (normalizedVat.startsWith(customerCountry)) {
    return normalizedVat
  }

  return `${customerCountry}${normalizedVat}`
}

const isReverseChargeEligible = (args: {
  customerContext: CustomerTaxContext
  customerCountry: string
  shippingCountry: string
}): boolean => {
  if (args.customerContext.customerType !== 'B2B') return false
  if (args.customerContext.vatValidationStatus !== 'valid') return false
  if (!normalizeVatNumber(args.customerContext.vatNumber || undefined)) return false

  const customerCountry = normalizeCountryCode(args.customerCountry)
  const shippingCountry = normalizeCountryCode(args.shippingCountry)

  if (!customerCountry || !shippingCountry) return false
  if (customerCountry === ITALY_COUNTRY_CODE) return false
  if (shippingCountry === ITALY_COUNTRY_CODE) return false

  return isEUCountry(customerCountry) && isEUCountry(shippingCountry)
}

const resolveAddressCountry = (args: {
  customerContext: CustomerTaxContext
  billingAddress?: AddressLike
  shippingAddress?: AddressLike
}) => {
  const billingCountry = normalizeCountryCode(args.billingAddress?.country)
  const shippingCountry = normalizeCountryCode(args.shippingAddress?.country || args.billingAddress?.country)

  const customerCountry =
    args.customerContext.customerType === 'B2C'
      ? billingCountry || normalizeCountryCode(args.customerContext.customerCountry)
      : normalizeCountryCode(args.customerContext.customerCountry) || billingCountry

  return {
    customerCountry,
    shippingCountry,
  }
}

const shouldUseMockStripeTax = (): boolean => {
  if (process.env.NODE_ENV !== 'test') return false
  if (process.env.MOCK_STRIPE_TAX === 'true') return true
  return !process.env.STRIPE_SECRET_KEY
}

const shouldFallbackWhenStripeTaxInactive = (): boolean => {
  if (process.env.STRIPE_TAX_ALLOW_INACTIVE_FALLBACK === 'true') return true
  if (process.env.STRIPE_TAX_ALLOW_INACTIVE_FALLBACK === 'false') return false
  return process.env.NODE_ENV !== 'production'
}

const shouldFallbackWhenNotCollecting = (): boolean => {
  if (process.env.STRIPE_TAX_ALLOW_NOT_COLLECTING_FALLBACK === 'true') return true
  if (process.env.STRIPE_TAX_ALLOW_NOT_COLLECTING_FALLBACK === 'false') return false
  return process.env.NODE_ENV !== 'production'
}

const resolveLineItems = async (args: {
  payload: Payload
  items: CartItemLike[]
  currency: string
  defaultTaxCode: string
}): Promise<ResolvedLineItem[]> => {
  const currencyCode = args.currency.toUpperCase()
  const priceField = `priceIn${currencyCode}`

  const productsCache = new Map<string, Record<string, unknown>>()
  const variantsCache = new Map<string, Record<string, unknown>>()

  const fetchProduct = async (id: string | number) => {
    const key = String(id)
    if (productsCache.has(key)) return productsCache.get(key)!

    const product = (await args.payload.findByID({
      collection: 'products',
      id,
      depth: 0,
      select: {
        [priceField]: true,
        taxCode: true,
      },
    })) as unknown as Record<string, unknown>

    productsCache.set(key, product)
    return product
  }

  const fetchVariant = async (id: string | number) => {
    const key = String(id)
    if (variantsCache.has(key)) return variantsCache.get(key)!

    const variant = (await args.payload.findByID({
      collection: 'variants',
      id,
      depth: 0,
      select: {
        [priceField]: true,
        taxCode: true,
      },
    })) as unknown as Record<string, unknown>

    variantsCache.set(key, variant)
    return variant
  }

  const lineItems: ResolvedLineItem[] = []

  for (const [index, item] of args.items.entries()) {
    const quantity = Math.max(1, Math.round(Number(item.quantity ?? 1)))
    const inlineTaxCode = normalizeTaxCode(item.taxCode)
    const inlineAmount = parseNumber(item.unitAmount) ?? parseNumber(item.amount)
    const variantID = resolveEntityID(item.variant)
    const productID = resolveEntityID(item.product)

    let unitAmountGross = inlineAmount
    let resolvedTaxCode = inlineTaxCode

    if (variantID !== null && variantID !== undefined) {
      const variant = await fetchVariant(variantID)
      unitAmountGross = unitAmountGross ?? parseNumber(variant[priceField]) ?? 0
      resolvedTaxCode =
        resolvedTaxCode ??
        normalizeTaxCode(typeof variant.taxCode === 'string' ? variant.taxCode : undefined)
    }

    if ((unitAmountGross === undefined || resolvedTaxCode === undefined) && productID !== null && productID !== undefined) {
      const product = await fetchProduct(productID)
      unitAmountGross = unitAmountGross ?? parseNumber(product[priceField]) ?? 0
      if (!resolvedTaxCode) {
        resolvedTaxCode = normalizeTaxCode(
          typeof product.taxCode === 'string' ? product.taxCode : undefined,
        )
      }
    }

    const lineAmountGross = roundMoney((unitAmountGross ?? 0) * quantity)
    const amountNet = grossToNetAtDefaultRate(lineAmountGross)

    lineItems.push({
      amountGross: lineAmountGross,
      amountNet,
      quantity,
      reference: buildReference(item, index),
      taxCode: resolvedTaxCode || args.defaultTaxCode,
    })
  }

  return lineItems
}

const toStripeAddress = (address?: AddressLike): Stripe.Tax.CalculationCreateParams.CustomerDetails.Address | undefined => {
  const country = normalizeCountryCode(address?.country)
  if (!country) return undefined

  return {
    country,
    city: normalizeText(address?.city),
    line1: normalizeText(address?.line1),
    line2: normalizeText(address?.line2),
    postal_code: normalizeText(address?.postal_code || address?.postalCode),
    state: normalizeText(address?.state),
  }
}

const shouldSkipVAT = (taxRegime: TaxRegime): boolean => {
  return taxRegime === 'reverse_charge' || taxRegime === 'export'
}

const mockStripeTaxCalculation = async (args: {
  defaultTaxCode: string
  taxRegime: TaxRegime
  resolvedLineItems: ResolvedLineItem[]
  shippingCostCents: number
}) => {
  const noVatPricing = shouldSkipVAT(args.taxRegime)
  const taxBehavior: 'exclusive' | 'inclusive' = noVatPricing ? 'exclusive' : 'inclusive'
  const shippingGross = roundMoney(args.shippingCostCents)
  const shippingNet = noVatPricing ? grossToNetAtDefaultRate(shippingGross) : shippingGross

  const subtotalGross = roundMoney(
    args.resolvedLineItems.reduce((acc, item) => acc + item.amountGross, 0),
  )
  const subtotalNet = roundMoney(args.resolvedLineItems.reduce((acc, item) => acc + item.amountNet, 0))

  const totalAmount = noVatPricing ? subtotalNet + shippingNet : subtotalGross + shippingGross
  const netAmount = subtotalNet + shippingNet
  const taxAmount = noVatPricing ? 0 : totalAmount - netAmount

  const lineItems = args.resolvedLineItems.map((item) => ({
    amount: noVatPricing ? item.amountNet : item.amountGross,
    quantity: item.quantity,
    reference: item.reference,
    tax_behavior: taxBehavior,
    tax_code: item.taxCode || args.defaultTaxCode,
  }))

  return {
    calculationId: `taxcalc_mock_${Date.now()}`,
    totalAmount: roundMoney(totalAmount),
    netAmount: roundMoney(netAmount),
    taxAmount: roundMoney(taxAmount),
    taxRate: noVatPricing ? 0 : STANDARD_ITALIAN_VAT_RATE,
    taxBehavior,
    lineItems,
    subtotalGross,
    subtotalNet: roundMoney(netAmount - shippingNet),
    shippingGross,
    shippingNet,
  }
}

export const calculateStripeTaxForCart = async (
  args: StripeTaxCalculationArgs,
): Promise<StripeTaxCalculationOutput> => {
  const defaultTaxCode = args.defaultTaxCode || process.env.STRIPE_TAX_DEFAULT_TAX_CODE || DEFAULT_STRIPE_TAX_CODE
  const shippingCostCents = roundMoney(args.shippingCostCents ?? 0)
  const currency = (args.currency || 'EUR').toLowerCase()
  const customerContext = await getCustomerTaxContext({
    payload: args.payload,
    user: args.user,
    fallbackCountry: args.billingAddress?.country,
  })

  const { customerCountry, shippingCountry } = resolveAddressCountry({
    customerContext,
    billingAddress: args.billingAddress,
    shippingAddress: args.shippingAddress,
  })

  if (!shippingCountry) {
    throw new Error('Shipping country is required to calculate tax.')
  }

  const reverseChargeEligible = isReverseChargeEligible({
    customerContext,
    customerCountry,
    shippingCountry,
  })

  const classification = classifyTransaction({
    customerCountry,
    shippingCountry,
    customerType: customerContext.customerType,
    vatValidationStatus: reverseChargeEligible ? 'valid' : customerContext.vatValidationStatus,
    vatNumber: customerContext.vatNumber,
  })

  const taxRegime = classification.regime
  const noVatPricing = shouldSkipVAT(taxRegime)
  const isReverseCharge = taxRegime === 'reverse_charge'

  let ossRegistrationStatus: OSSRegistrationStatus = taxRegime === 'oss' ? 'unchecked' : 'not_applicable'

  if (taxRegime === 'oss') {
    ossRegistrationStatus = await verifyOSSRegistration({
      stripe: args.stripe,
      countryCode: shippingCountry,
    })

    if (ossRegistrationStatus === 'missing') {
      throw new Error(`Tax registration missing for OSS destination ${shippingCountry}.`)
    }
  }

  const resolvedLineItems = await resolveLineItems({
    payload: args.payload,
    items: args.items,
    currency,
    defaultTaxCode,
  })

  const subtotalGross = roundMoney(resolvedLineItems.reduce((acc, item) => acc + item.amountGross, 0))
  const taxBehavior: 'exclusive' | 'inclusive' = noVatPricing ? 'exclusive' : 'inclusive'
  const shippingGross = shippingCostCents
  const shippingNet = noVatPricing ? grossToNetAtDefaultRate(shippingGross) : shippingGross

  if (shouldUseMockStripeTax()) {
    const mock = await mockStripeTaxCalculation({
      defaultTaxCode,
      taxRegime,
      resolvedLineItems,
      shippingCostCents,
    })

    return {
      calculationId: mock.calculationId,
      totalAmount: mock.totalAmount,
      netAmount: mock.netAmount,
      taxAmount: mock.taxAmount,
      taxRate: mock.taxRate,
      taxBehavior: mock.taxBehavior,
      isReverseCharge,
      taxRegime,
      classification,
      ossRegistrationStatus,
      customerCountry,
      shippingCountry,
      customerType: customerContext.customerType,
      vatValidationStatus: customerContext.vatValidationStatus,
      vatNumber: customerContext.vatNumber || undefined,
      legalName: customerContext.legalName || undefined,
      fiscalCode: customerContext.fiscalCode || undefined,
      pec: customerContext.pec || undefined,
      sdiCode: customerContext.sdiCode || undefined,
      lineItems: mock.lineItems,
      subtotalGross: mock.subtotalGross,
      subtotalNet: mock.subtotalNet,
      shippingGross: mock.shippingGross,
      shippingNet: mock.shippingNet,
    }
  }

  if (!args.stripe) {
    throw new Error('Stripe client is required for live tax calculations.')
  }

  const stripeAddress = toStripeAddress(args.shippingAddress || args.billingAddress)
  if (!stripeAddress?.country) {
    throw new Error('Shipping address country is required for Stripe Tax.')
  }

  const formattedVatID =
    customerContext.customerType === 'B2B' && isEUCountry(customerCountry)
      ? formatEuVatID(customerCountry, customerContext.vatNumber || undefined)
      : undefined

  const lineItems: Stripe.Tax.CalculationCreateParams.LineItem[] = resolvedLineItems.map((item) => ({
    amount: noVatPricing ? item.amountNet : item.amountGross,
    quantity: item.quantity,
    reference: item.reference,
    tax_behavior: taxBehavior,
    tax_code: item.taxCode || defaultTaxCode,
  }))

  let finalizedCalculation: Stripe.Tax.Calculation

  try {
    finalizedCalculation = await args.stripe.tax.calculations.create({
      currency,
      line_items: lineItems,
      customer_details: {
        address: stripeAddress,
        address_source: 'shipping',
        tax_ids: formattedVatID ? [{ type: 'eu_vat', value: formattedVatID }] : undefined,
      },
      ...(shippingCostCents > 0
        ? {
            shipping_cost: {
              amount: noVatPricing ? shippingNet : shippingGross,
              tax_behavior: taxBehavior,
            },
          }
        : {}),
    })
  } catch (error) {
    const stripeCode =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : ''

    if (stripeCode === 'stripe_tax_inactive' && shouldFallbackWhenStripeTaxInactive()) {
      const mock = await mockStripeTaxCalculation({
        defaultTaxCode,
        taxRegime,
        resolvedLineItems,
        shippingCostCents,
      })

      return {
        calculationId: mock.calculationId,
        totalAmount: mock.totalAmount,
        netAmount: mock.netAmount,
        taxAmount: mock.taxAmount,
        taxRate: mock.taxRate,
        taxBehavior: mock.taxBehavior,
        isReverseCharge,
        taxRegime,
        classification,
        ossRegistrationStatus,
        customerCountry,
        shippingCountry,
        customerType: customerContext.customerType,
        vatValidationStatus: customerContext.vatValidationStatus,
        vatNumber: customerContext.vatNumber || undefined,
        legalName: customerContext.legalName || undefined,
        fiscalCode: customerContext.fiscalCode || undefined,
        pec: customerContext.pec || undefined,
        sdiCode: customerContext.sdiCode || undefined,
        lineItems: mock.lineItems,
        subtotalGross: mock.subtotalGross,
        subtotalNet: mock.subtotalNet,
        shippingGross: mock.shippingGross,
        shippingNet: mock.shippingNet,
      }
    }

    throw error
  }

  const taxAmount = roundMoney(
    finalizedCalculation.tax_amount_exclusive + finalizedCalculation.tax_amount_inclusive,
  )
  const hasNotCollectingBreakdown = finalizedCalculation.tax_breakdown.some(
    (entry) => entry.taxability_reason === 'not_collecting',
  )

  if (hasNotCollectingBreakdown && shouldFallbackWhenNotCollecting()) {
    const mock = await mockStripeTaxCalculation({
      defaultTaxCode,
      taxRegime,
      resolvedLineItems,
      shippingCostCents,
    })

    return {
      calculationId: mock.calculationId,
      totalAmount: mock.totalAmount,
      netAmount: mock.netAmount,
      taxAmount: mock.taxAmount,
      taxRate: mock.taxRate,
      taxBehavior: mock.taxBehavior,
      isReverseCharge,
      taxRegime,
      classification,
      ossRegistrationStatus,
      customerCountry,
      shippingCountry,
      customerType: customerContext.customerType,
      vatValidationStatus: customerContext.vatValidationStatus,
      vatNumber: customerContext.vatNumber || undefined,
      legalName: customerContext.legalName || undefined,
      fiscalCode: customerContext.fiscalCode || undefined,
      pec: customerContext.pec || undefined,
      sdiCode: customerContext.sdiCode || undefined,
      lineItems: mock.lineItems,
      subtotalGross: mock.subtotalGross,
      subtotalNet: mock.subtotalNet,
      shippingGross: mock.shippingGross,
      shippingNet: mock.shippingNet,
    }
  }

  const netAmount = roundMoney(finalizedCalculation.amount_total - taxAmount)
  const taxRate = finalizedCalculation.tax_breakdown[0]?.tax_rate_details?.percentage_decimal
    ? Number(finalizedCalculation.tax_breakdown[0].tax_rate_details.percentage_decimal)
    : 0

  return {
    calculationId: finalizedCalculation.id || '',
    totalAmount: roundMoney(finalizedCalculation.amount_total),
    netAmount,
    taxAmount,
    taxRate,
    taxBehavior,
    isReverseCharge,
    taxRegime,
    classification,
    ossRegistrationStatus,
    customerCountry,
    shippingCountry,
    customerType: customerContext.customerType,
    vatValidationStatus: customerContext.vatValidationStatus,
    vatNumber: customerContext.vatNumber || undefined,
    legalName: customerContext.legalName || undefined,
    fiscalCode: customerContext.fiscalCode || undefined,
    pec: customerContext.pec || undefined,
    sdiCode: customerContext.sdiCode || undefined,
    lineItems,
    subtotalGross,
    subtotalNet: roundMoney(netAmount - shippingNet),
    shippingGross,
    shippingNet,
  }
}
