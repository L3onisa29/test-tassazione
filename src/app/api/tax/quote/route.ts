import { getCustomerTaxContext } from '@/lib/tax/context'
import { computeTaxDecision } from '@/lib/tax/engine'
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
    shippingAddressId?: number
    shippingCountry?: string
    customerCountry?: string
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
        ...(user ? { overrideAccess: false, user } : {}),
      })
      shippingCountry = (shippingAddress.country || '').toUpperCase()
    } catch (error) {
      payload.logger.warn({ err: error }, 'Failed to resolve shipping address in /api/tax/quote')
    }
  }

  const billingCountry = (body.customerCountry || '').trim().toUpperCase()
  const customerContext = await getCustomerTaxContext({
    payload,
    user,
    fallbackCountry: billingCountry,
  })

  const customerType = customerContext.customerType
  const customerCountry = customerContext.customerCountry
  const vatValidationStatus = customerContext.vatValidationStatus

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
        return { catalogSubtotalGross: catalogSubtotal, shippingGross: body.shippingGross }
      })()

  const decision = computeTaxDecision({
    customerType,
    customerCountry,
    shippingCountry,
    vatValidationStatus,
    ...taxInput,
  })

  const includeDebugTaxDetails =
    process.env.NODE_ENV !== 'production' || process.env.TAX_QUOTE_DEBUG === 'true'

  if (!includeDebugTaxDetails) {
    return Response.json({
      total: decision.total,
    })
  }

  return Response.json({
    total: decision.total,
    customerCountry,
    customerType: decision.resolvedCustomerType,
    shippingCountry,
    vatRate: decision.vatRate,
    taxAmount: decision.taxAmount,
    subtotalGross: decision.subtotalGross,
    reasonCode: decision.reasonCode,
    isVatExempt: decision.isVatExempt,
    vatValidationStatus,
  })
}
