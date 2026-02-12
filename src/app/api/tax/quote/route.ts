import { taxConfig } from '@/lib/tax/config'
import { getCustomerTaxContext } from '@/lib/tax/context'
import { computeTaxDecision } from '@/lib/tax/engine'
import { isEUCountry } from '@/lib/tax/euCountries'
import configPromise from '@payload-config'
import { headers as getHeaders } from 'next/headers'
import { getPayload } from 'payload'

type QuoteItem = {
  quantity?: number
  unitAmount?: number
  amount?: number
}

const computeSubtotalFromItems = (items: QuoteItem[] = []): number => {
  return items.reduce((acc, item) => {
    const quantity = Number(item.quantity || 0)
    const unitAmount = Number(item.unitAmount ?? item.amount ?? 0)
    return acc + Math.round(quantity * unitAmount)
  }, 0)
}

export async function POST(request: Request): Promise<Response> {
  const payload = await getPayload({ config: configPromise })
  const headers = await getHeaders()
  const { user } = await payload.auth({ headers })

  const body = (await request.json().catch(() => ({}))) as {
    customerProfileId?: number
    shippingAddressId?: number
    shippingCountry?: string
    customerCountry?: string
    customerType?: 'B2B' | 'B2C'
    vatValidationStatus?: 'valid' | 'invalid' | 'not_checked' | 'error'
    items?: QuoteItem[]
    subtotalGross?: number
    subtotalNet?: number
    shippingGross?: number
    shippingNet?: number
  }

  let shippingCountry = (body.shippingCountry || '').trim().toUpperCase()

  if (!shippingCountry && body.shippingAddressId) {
    try {
      const shippingAddress = await payload.findByID({
        collection: 'addresses',
        id: body.shippingAddressId,
      })
      shippingCountry = (shippingAddress.country || '').toUpperCase()
    } catch (error) {
      payload.logger.warn({ err: error }, 'Failed to resolve shipping address in /api/tax/quote')
    }
  }

  let customerType = body.customerType
  let customerCountry = (body.customerCountry || '').trim().toUpperCase()
  let vatValidationStatus = body.vatValidationStatus

  const addressCountriesProvided = customerCountry !== '' && shippingCountry !== ''

  if (body.customerProfileId) {
    const profile = await payload.findByID({
      collection: 'customer-profiles',
      id: body.customerProfileId,
    })

    customerType = customerType || profile.customerType
    customerCountry = addressCountriesProvided
      ? customerCountry
      : (profile.countryCode || customerCountry).toUpperCase()
    vatValidationStatus = profile.vatValidationStatus || vatValidationStatus
  } else {
    const customerContext = await getCustomerTaxContext({
      payload,
      user,
      fallbackCountry: customerCountry,
    })

    customerType = customerContext.customerType
    vatValidationStatus = customerContext.vatValidationStatus
    customerCountry = addressCountriesProvided ? customerCountry : customerContext.customerCountry
  }

  const hasCartTaxTotals =
    typeof body.subtotalNet === 'number' && typeof body.subtotalGross === 'number'

  const taxInput = hasCartTaxTotals
    ? {
        subtotalNet: body.subtotalNet!,
        subtotalGross: body.subtotalGross!,
        shippingNet: body.shippingNet,
      }
    : (() => {
        const catalogSubtotal =
          typeof body.subtotalGross === 'number'
            ? Math.round(body.subtotalGross)
            : computeSubtotalFromItems(body.items)
        return taxConfig.catalogPricesAre === 'net'
          ? { catalogSubtotalNet: catalogSubtotal, shippingNet: body.shippingNet }
          : { catalogSubtotalGross: catalogSubtotal, shippingGross: body.shippingGross }
      })()

  const decision = computeTaxDecision({
    customerType: customerType || 'B2C',
    customerCountry,
    shippingCountry,
    vatValidationStatus: vatValidationStatus || 'not_checked',
    ...taxInput,
  })

  const resolvedCustomerType = customerType || 'B2C'
  const finalVatStatus = vatValidationStatus || 'not_checked'
  const isB2BBlocked =
    resolvedCustomerType === 'B2B' && isEUCountry(customerCountry) && finalVatStatus !== 'valid'

  return Response.json({
    customerCountry,
    customerType: decision.resolvedCustomerType,
    shippingCountry,
    vatRate: decision.vatRate,
    taxAmount: decision.taxAmount,
    subtotalGross: decision.subtotalGross,
    total: decision.total,
    reasonCode: decision.reasonCode,
    isVatExempt: decision.isVatExempt,
    vatValidationStatus: finalVatStatus,
    isB2BBlocked,
  })
}
