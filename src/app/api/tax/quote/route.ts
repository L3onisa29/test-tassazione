import { calculateStripeTaxForCart } from '@/lib/tax/stripeTax'
import configPromise from '@payload-config'
import { headers as getHeaders } from 'next/headers'
import { getPayload } from 'payload'
import Stripe from 'stripe'

type QuoteItem = {
  id?: string | number | null
  productID?: string | number | null
  product?: { id?: string | number | null; taxCode?: string | null } | string | number | null
  variantID?: string | number | null
  variant?: { id?: string | number | null; taxCode?: string | null } | string | number | null
  quantity?: number | null
  unitAmount?: number | null
  amount?: number | null
  taxCode?: string | null
  reference?: string | null
}

export async function POST(request: Request): Promise<Response> {
  const payload = await getPayload({ config: configPromise })
  const headers = await getHeaders()
  const { user } = await payload.auth({ headers })

  const body = (await request.json().catch(() => ({}))) as {
    shippingAddressId?: number
    shippingAddress?: {
      line1?: string
      line2?: string
      city?: string
      state?: string
      postal_code?: string
      postalCode?: string
      country?: string
    }
    billingAddress?: {
      line1?: string
      line2?: string
      city?: string
      state?: string
      postal_code?: string
      postalCode?: string
      country?: string
    }
    shippingCountry?: string
    customerCountry?: string
    items?: QuoteItem[]
    subtotalGross?: number
    shippingCostCents?: number
    currency?: string
  }

  const shippingAddressFromBody = body.shippingAddress || {}
  const billingAddressFromBody = body.billingAddress || {}

  let shippingCountry =
    (shippingAddressFromBody.country || body.shippingCountry || '').trim().toUpperCase()

  if (!shippingCountry && body.shippingAddressId) {
    try {
      const shippingAddress = await payload.findByID({
        collection: 'addresses',
        id: body.shippingAddressId,
        ...(user ? { overrideAccess: false, user } : {}),
      })
      shippingCountry = (shippingAddress.country || '').toUpperCase()

      if (!shippingAddressFromBody.country) {
        shippingAddressFromBody.country = shippingAddress.country || ''
      }
      if (!shippingAddressFromBody.city) {
        shippingAddressFromBody.city = shippingAddress.city || ''
      }
      if (!shippingAddressFromBody.line1) {
        shippingAddressFromBody.line1 = shippingAddress.addressLine1 || ''
      }
      if (!shippingAddressFromBody.line2) {
        shippingAddressFromBody.line2 = shippingAddress.addressLine2 || ''
      }
      if (!shippingAddressFromBody.postal_code) {
        shippingAddressFromBody.postal_code = shippingAddress.postalCode || ''
      }
      if (!shippingAddressFromBody.state) {
        shippingAddressFromBody.state = shippingAddress.state || ''
      }
    } catch (error) {
      payload.logger.warn({ err: error }, 'Failed to resolve shipping address in /api/tax/quote')
    }
  }

  if (!shippingAddressFromBody.country && shippingCountry) {
    shippingAddressFromBody.country = shippingCountry
  }

  if (!billingAddressFromBody.country && body.customerCountry) {
    billingAddressFromBody.country = body.customerCountry
  }

  const normalizedItems = (body.items || []).map((item) => ({
    ...item,
    product:
      item?.product ??
      (typeof item?.productID === 'string' || typeof item?.productID === 'number'
        ? item.productID
        : undefined),
    variant:
      item?.variant ??
      (typeof item?.variantID === 'string' || typeof item?.variantID === 'number'
        ? item.variantID
        : undefined),
  }))

  const items = argsHasItems(normalizedItems)
    ? normalizedItems
    : typeof body.subtotalGross === 'number'
      ? [{ amount: Math.round(body.subtotalGross), quantity: 1, reference: 'fallback-subtotal' }]
      : []

  if (items.length === 0) {
    return Response.json({ error: 'At least one cart item or subtotal is required.' }, { status: 400 })
  }

  const stripe = process.env.STRIPE_SECRET_KEY
    ? new Stripe(process.env.STRIPE_SECRET_KEY, {
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore - Stripe API version typing only includes latest on the installed package
        apiVersion: '2025-03-31.basil',
      })
    : undefined

  try {
    const result = await calculateStripeTaxForCart({
      payload,
      stripe,
      user,
      currency: body.currency || 'EUR',
      items,
      shippingAddress: shippingAddressFromBody,
      billingAddress: billingAddressFromBody,
      shippingCostCents: body.shippingCostCents ?? 0,
    })

    return Response.json({
      total: result.totalAmount,
      totalAmount: result.totalAmount,
      netAmount: result.netAmount,
      taxAmount: result.taxAmount,
      taxRate: result.taxRate,
      taxRegime: result.taxRegime,
      classification: result.classification,
      ossRegistrationStatus: result.ossRegistrationStatus,
      isReverseCharge: result.isReverseCharge,
      taxBehavior: result.taxBehavior,
      calculationId: result.calculationId,
      customerCountry: result.customerCountry,
      customerType: result.customerType,
      shippingCountry: result.shippingCountry,
      vatValidationStatus: result.vatValidationStatus,
      subtotalGross: result.subtotalGross,
      subtotalNet: result.subtotalNet,
      shippingGross: result.shippingGross,
      shippingNet: result.shippingNet,
    })
  } catch (error) {
    payload.logger.error?.({ err: error }, 'Stripe Tax quote calculation failed')
    return Response.json(
      {
        error: 'Unable to calculate tax for the current cart and address.',
      },
      { status: 422 },
    )
  }
}

const argsHasItems = (items?: QuoteItem[]): boolean => {
  return Array.isArray(items) && items.length > 0
}
