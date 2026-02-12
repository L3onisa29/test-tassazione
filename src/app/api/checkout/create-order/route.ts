import { validateAddress } from '@/lib/address/google'
import { computeCartTaxTotals } from '@/lib/tax/cartTotals'
import { calculateAndStoreTaxDecision } from '@/payments/taxPersistence'
import configPromise from '@payload-config'
import { headers as getHeaders } from 'next/headers'
import { getPayload } from 'payload'

type RequestBody = {
  cartId?: number
  paymentMethod?: 'stripe' | 'bank_transfer'
  billingAddressId?: number
  shippingAddressId?: number
}

const getRelationshipID = (value: unknown): number | null => {
  if (typeof value === 'number') return value
  if (value && typeof value === 'object' && 'id' in value && typeof value.id === 'number') {
    return value.id
  }

  return null
}

export async function POST(request: Request): Promise<Response> {
  const payload = await getPayload({ config: configPromise })
  const headers = await getHeaders()
  const { user } = await payload.auth({ headers })

  if (!user) {
    return Response.json({ error: 'Authentication is required.' }, { status: 401 })
  }

  const body = (await request.json().catch(() => ({}))) as RequestBody

  if (!body.cartId || !body.paymentMethod || !body.billingAddressId) {
    return Response.json(
      {
        error: 'cartId, paymentMethod and billingAddressId are required',
      },
      { status: 400 },
    )
  }

  if (body.paymentMethod === 'stripe') {
    return Response.json(
      {
        error:
          'Use /api/payments/stripe/initiate and /api/payments/stripe/confirm-order for card payments.',
      },
      { status: 409 },
    )
  }

  const cart = await payload.findByID({ collection: 'carts', id: body.cartId })

  const cartCustomerID = getRelationshipID(cart.customer)
  if (!cartCustomerID || cartCustomerID !== user.id) {
    return Response.json({ error: 'Cart not found for current user.' }, { status: 404 })
  }

  const billingAddress = await payload.findByID({
    collection: 'addresses',
    id: body.billingAddressId,
  })

  const shippingAddress = body.shippingAddressId
    ? await payload.findByID({ collection: 'addresses', id: body.shippingAddressId })
    : billingAddress

  const addressValidation = await validateAddress({
    addressLine1: shippingAddress.addressLine1,
    addressLine2: shippingAddress.addressLine2,
    city: shippingAddress.city,
    state: shippingAddress.state,
    postalCode: shippingAddress.postalCode,
    country: shippingAddress.country,
  })

  if (!addressValidation.isDeliverable) {
    return Response.json(
      {
        error: 'Shipping address is not deliverable.',
        validation: addressValidation,
      },
      { status: 422 },
    )
  }

  const { subtotalNet, subtotalGross } = await computeCartTaxTotals({
    payload,
    items: cart.items ?? [],
    currency: cart.currency ?? 'EUR',
  })

  const { taxDecision, taxDecisionDoc, customerContext } = await calculateAndStoreTaxDecision({
    payload,
    user,
    billingAddress,
    shippingAddress,
    subtotalNet,
    subtotalGross,
  })

  const transaction = await payload.create({
    collection: 'transactions',
    data: {
      customer: user.id,
      amount: taxDecision.total,
      cart: cart.id,
      billingAddress,
      items: cart.items,
      currency: cart.currency,
      paymentMethod: 'bank_transfer',
      status: 'pending',
      paymentStatus: 'pending_bank_transfer',
      taxDecision: taxDecisionDoc.id,
      taxContext: {
        customerType: customerContext.customerType,
        customerCountry: customerContext.customerCountry,
        shippingCountry: (shippingAddress.country || '').toUpperCase(),
        vatValidationStatus: customerContext.vatValidationStatus,
        vatRate: taxDecision.vatRate,
        reasonCode: taxDecision.reasonCode,
        subtotalGross: taxDecision.subtotalGross,
        subtotalNet: taxDecision.subtotalNet,
        shippingGross: taxDecision.shippingGross,
        shippingNet: taxDecision.shippingNet,
        taxAmount: taxDecision.taxAmount,
        total: taxDecision.total,
      },
    },
  })

  const order = await payload.create({
    collection: 'orders',
    data: {
      customer: user.id,
      amount: taxDecision.total,
      currency: cart.currency,
      items: cart.items,
      shippingAddress,
      status: 'processing',
      paymentStatus: 'pending_bank_transfer',
      paymentMethodLabel: 'bank_transfer',
      transactions: [transaction.id],
      taxDecision: taxDecisionDoc.id,
      taxContext: {
        customerType: customerContext.customerType,
        customerCountry: customerContext.customerCountry,
        shippingCountry: (shippingAddress.country || '').toUpperCase(),
        vatValidationStatus: customerContext.vatValidationStatus,
        vatRate: taxDecision.vatRate,
        reasonCode: taxDecision.reasonCode,
        subtotalGross: taxDecision.subtotalGross,
        subtotalNet: taxDecision.subtotalNet,
        shippingGross: taxDecision.shippingGross,
        shippingNet: taxDecision.shippingNet,
        taxAmount: taxDecision.taxAmount,
        total: taxDecision.total,
      },
    },
  })

  await payload.update({
    collection: 'transactions',
    id: transaction.id,
    data: {
      order: order.id,
    },
  })

  await payload.update({
    collection: 'carts',
    id: cart.id,
    data: {
      purchasedAt: new Date().toISOString(),
    },
  })

  return Response.json({
    orderId: order.id,
    orderNumber: String(order.id),
    paymentContext: {
      paymentMethod: 'bank_transfer',
      paymentStatus: 'pending_bank_transfer',
    },
  })
}
