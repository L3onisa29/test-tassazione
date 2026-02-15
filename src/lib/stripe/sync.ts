import { notifyOrderPlaced } from '@/lib/orders/orderNotifications'
import { writeSucceededPaymentTaxRecord } from '@/lib/tax/persistence'
import type { Endpoint } from 'payload'
import Stripe from 'stripe'

type FlatCartItem = {
  id?: string | number
  product?: string | number
  quantity?: number
  variant?: string | number
  [key: string]: unknown
}

type SyncStripePaymentIntentArgs = {
  cartsSlug: string
  customerEmail?: string
  ordersSlug: string
  paymentIntentID: string
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  req: Parameters<NonNullable<Endpoint['handler']>>[0]
  source: 'confirm-order' | 'webhook'
  stripe: Stripe
  transactionsSlug: string
}

export type SyncResultStatus =
  | 'failed'
  | 'not_found'
  | 'pending'
  | 'pending_webhook'
  | 'succeeded'

export type SyncResult = {
  message: string
  orderID?: number
  paymentIntentID: string
  status: SyncResultStatus
  transactionID?: number
}

const toStringID = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (value && typeof value === 'object' && 'id' in value) {
    const nested = (value as { id?: string | number | null }).id
    if (typeof nested === 'string') return nested
    if (typeof nested === 'number') return String(nested)
  }
  return undefined
}

const toNumericID = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  if (value && typeof value === 'object' && 'id' in value) {
    const nested = (value as { id?: string | number | null }).id
    if (typeof nested === 'number' && Number.isFinite(nested)) return nested
    if (typeof nested === 'string') {
      const parsed = Number(nested)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}

const safeJSONParse = <T>(value?: string | null): T | undefined => {
  if (!value) return undefined
  try {
    return JSON.parse(value) as T
  } catch {
    return undefined
  }
}

const findTransactionByPaymentIntentID = async (args: {
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  paymentIntentID: string
  transactionsSlug: string
}) => {
  const result = await args.payload.find({
    collection: args.transactionsSlug as any,
    where: {
      'stripe.paymentIntentID': {
        equals: args.paymentIntentID,
      },
    },
    limit: 1,
  })

  return result.docs[0] as Record<string, any> | undefined
}

const decrementInventoryForItems = async (args: {
  items: FlatCartItem[]
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
}) => {
  for (const item of args.items) {
    const quantity = Number(item.quantity || 0)
    if (!quantity || quantity <= 0) continue

    if (item.variant) {
      const variantID = toStringID(item.variant)
      if (!variantID) continue

      await args.payload.db.updateOne({
        collection: 'variants',
        id: variantID,
        data: {
          inventory: {
            $inc: quantity * -1,
          },
        },
      })

      continue
    }

    if (item.product) {
      const productID = toStringID(item.product)
      if (!productID) continue

      await args.payload.db.updateOne({
        collection: 'products',
        id: productID,
        data: {
          inventory: {
            $inc: quantity * -1,
          },
        },
      })
    }
  }
}

const createOrUpdateTaxTransaction = async (args: {
  orderID?: string
  paymentIntent: Stripe.PaymentIntent
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  stripe: Stripe
  transaction: Record<string, any>
}) => {
  const calculationID =
    args.paymentIntent.metadata.tax_calculation_id ||
    args.paymentIntent.metadata.taxCalculationID ||
    args.transaction.stripeTaxCalculationID ||
    args.transaction.taxContext?.taxCalculationID

  if (!calculationID) {
    return undefined
  }

  if (typeof args.transaction.stripeTaxTransactionID === 'string' && args.transaction.stripeTaxTransactionID) {
    return args.transaction.stripeTaxTransactionID
  }

  try {
    const taxTransaction = await args.stripe.tax.transactions.createFromCalculation({
      calculation: calculationID,
      reference: args.paymentIntent.id,
      metadata: args.orderID ? { order_id: args.orderID } : undefined,
    })

    return taxTransaction.id
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    const lower = message.toLowerCase()

    if (lower.includes('already created') || lower.includes('already exists') || lower.includes('duplicate')) {
      const existingTaxTransactionID = message.match(/\btax_[A-Za-z0-9]+\b/)?.[0]
      if (existingTaxTransactionID) {
        args.payload.logger.info(
          {
            calculationID,
            existingTaxTransactionID,
            paymentIntentID: args.paymentIntent.id,
          },
          'Stripe tax transaction already exists, reusing existing ID',
        )
        return existingTaxTransactionID
      }

      args.payload.logger.warn(
        {
          calculationID,
          paymentIntentID: args.paymentIntent.id,
        },
        'Stripe tax transaction already exists but ID was not returned by error message',
      )
      return undefined
    }

    throw error
  }
}

const createOrderFromPaymentIntent = async (args: {
  cartsSlug: string
  customerEmail?: string
  ordersSlug: string
  paymentIntent: Stripe.PaymentIntent
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  req: Parameters<NonNullable<Endpoint['handler']>>[0]
  transaction: Record<string, any>
  transactionsSlug: string
}) => {
  const cartID = toStringID(args.paymentIntent.metadata.cartID) || toStringID(args.transaction.cart)
  const cartItemsSnapshot =
    safeJSONParse<FlatCartItem[]>(args.paymentIntent.metadata.cartItemsSnapshot) ||
    (Array.isArray(args.transaction.items) ? (args.transaction.items as FlatCartItem[]) : undefined)

  if (!cartItemsSnapshot || cartItemsSnapshot.length === 0) {
    throw new Error('Cart items snapshot not found or invalid in the PaymentIntent metadata')
  }

  const shippingAddress =
    safeJSONParse<Record<string, unknown>>(args.paymentIntent.metadata.shippingAddress) ||
    args.transaction.billingAddress

  const order = await args.payload.create({
    collection: args.ordersSlug as any,
    data: {
      amount: args.paymentIntent.amount,
      currency: args.paymentIntent.currency.toUpperCase(),
      ...(args.req.user ? { customer: args.req.user.id } : { customerEmail: args.customerEmail }),
      items: cartItemsSnapshot,
      shippingAddress,
      status: 'processing',
      transactions: [args.transaction.id],
      taxDecision: toNumericID(args.paymentIntent.metadata.taxDecisionID) || toNumericID(args.transaction.taxDecision),
      taxContext: args.transaction.taxContext,
      fiscalSnapshot: args.transaction.fiscalSnapshot,
      paymentStatus: 'paid',
      paymentMethodLabel: 'stripe_card',
      stripeTaxCalculationID:
        args.paymentIntent.metadata.tax_calculation_id || args.paymentIntent.metadata.taxCalculationID,
      stripeTaxTransactionID: args.transaction.stripeTaxTransactionID,
    },
  })

  if (cartID) {
    await args.payload.update({
      collection: args.cartsSlug as any,
      id: cartID,
      data: {
        purchasedAt: new Date().toISOString(),
      },
    })
  }

  await decrementInventoryForItems({
    payload: args.payload,
    items: cartItemsSnapshot,
  })

  await args.payload.update({
    collection: args.transactionsSlug as any,
    id: args.transaction.id,
    data: {
      order: order.id,
      status: 'succeeded',
      paymentStatus: 'paid',
    },
  })

  return order
}

export const syncStripePaymentIntent = async (args: SyncStripePaymentIntentArgs): Promise<SyncResult> => {
  const paymentIntent = await args.stripe.paymentIntents.retrieve(args.paymentIntentID)
  const transaction = await findTransactionByPaymentIntentID({
    payload: args.payload,
    transactionsSlug: args.transactionsSlug,
    paymentIntentID: args.paymentIntentID,
  })

  if (!transaction) {
    return {
      message: 'Transaction not found for the provided PaymentIntent ID.',
      paymentIntentID: args.paymentIntentID,
      status: 'not_found',
    }
  }

  const existingOrderID = toNumericID(transaction.order)
  if (existingOrderID) {
    return {
      message: 'Order already finalized.',
      orderID: existingOrderID,
      paymentIntentID: args.paymentIntentID,
      status: 'succeeded',
      transactionID: toNumericID(transaction.id),
    }
  }

  if (paymentIntent.status !== 'succeeded') {
    if (
      paymentIntent.status === 'canceled' ||
      paymentIntent.status === 'requires_payment_method' ||
      paymentIntent.status === 'requires_action'
    ) {
      await args.payload.update({
        collection: args.transactionsSlug as any,
        id: transaction.id,
        data: {
          paymentStatus: 'failed',
          status: paymentIntent.status === 'canceled' ? 'cancelled' : 'failed',
        },
      })

      return {
        message: `PaymentIntent is ${paymentIntent.status}.`,
        paymentIntentID: args.paymentIntentID,
        status: 'failed',
        transactionID: toNumericID(transaction.id),
      }
    }

    return {
      message:
        args.source === 'confirm-order'
          ? 'Payment received, waiting for webhook finalization.'
          : `PaymentIntent is ${paymentIntent.status}.`,
      paymentIntentID: args.paymentIntentID,
      status: 'pending_webhook',
      transactionID: toNumericID(transaction.id),
    }
  }

  const customerEmail =
    args.customerEmail ||
    (typeof transaction.customerEmail === 'string' ? transaction.customerEmail : undefined)

  const order = await createOrderFromPaymentIntent({
    cartsSlug: args.cartsSlug,
    customerEmail,
    ordersSlug: args.ordersSlug,
    paymentIntent,
    payload: args.payload,
    req: args.req,
    transaction,
    transactionsSlug: args.transactionsSlug,
  })

  const orderID = toStringID(order.id)

  try {
    await notifyOrderPlaced({
      context: {
        paymentIntentID: args.paymentIntentID,
        transactionID: toNumericID(transaction.id),
      },
      payload: args.payload as any,
      order,
      customerEmail,
    })
  } catch (error) {
    args.payload.logger.warn(
      {
        err: error,
        orderID: order.id,
        paymentIntentID: args.paymentIntentID,
        transactionID: transaction.id,
      },
      'Order notification failed after sync',
    )
  }

  try {
    await args.stripe.paymentIntents.update(paymentIntent.id, {
      metadata: {
        ...paymentIntent.metadata,
        order_id: orderID || '',
      },
    })
  } catch (error) {
    args.payload.logger.warn(
      { err: error, paymentIntentID: paymentIntent.id, orderID },
      'Unable to update PaymentIntent metadata with order_id',
    )
  }

  try {
    const stripeTaxTransactionID = await createOrUpdateTaxTransaction({
      payload: args.payload,
      stripe: args.stripe,
      paymentIntent,
      orderID,
      transaction,
    })

    if (stripeTaxTransactionID) {
      await args.payload.update({
        collection: args.transactionsSlug as any,
        id: transaction.id,
        data: {
          stripeTaxTransactionID,
          stripeTaxCalculationID:
            paymentIntent.metadata.tax_calculation_id || paymentIntent.metadata.taxCalculationID,
          taxContext: {
            ...(transaction.taxContext || {}),
            taxTransactionID: stripeTaxTransactionID,
          },
        },
      })

      if (orderID) {
        await args.payload.update({
          collection: args.ordersSlug as any,
          id: orderID,
          data: {
            stripeTaxTransactionID,
            stripeTaxCalculationID:
              paymentIntent.metadata.tax_calculation_id || paymentIntent.metadata.taxCalculationID,
            taxContext: {
              ...(transaction.taxContext || {}),
              taxTransactionID: stripeTaxTransactionID,
            },
          },
        })
      }
    }
  } catch (error) {
    args.payload.logger.warn(
      { err: error, paymentIntentID: args.paymentIntentID, orderID, transactionID: transaction.id },
      'Tax transaction sync failed after order finalization',
    )
  }

  try {
    await writeSucceededPaymentTaxRecord({
      paymentIntent,
      transaction,
    })
  } catch (error) {
    args.payload.logger.warn(
      { err: error, paymentIntentID: args.paymentIntentID, orderID, transactionID: transaction.id },
      'Tax SQL persistence failed after order finalization',
    )
  }

  return {
    message: 'Order finalized successfully.',
    orderID: toNumericID(order.id),
    paymentIntentID: args.paymentIntentID,
    status: 'succeeded',
    transactionID: toNumericID(transaction.id),
  }
}
