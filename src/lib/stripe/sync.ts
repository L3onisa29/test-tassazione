import { notifyOrderPlaced } from '@/lib/orders/orderNotifications'
import {
  isLikelyDuplicateKeyError,
  safeJSONParse,
  toNumericID,
  toStringID,
} from '@/lib/stripe/utils'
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

type OrderDoc = {
  id: number | string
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

class OutOfStockError extends Error {
  constructor(message = 'One or more items in your cart are out of stock.') {
    super(message)
    this.name = 'OutOfStockError'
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

const findOrderByPaymentIntentID = async (args: {
  ordersSlug: string
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  paymentIntentID: string
}) => {
  const result = await args.payload.find({
    collection: args.ordersSlug as any,
    where: {
      stripePaymentIntentID: {
        equals: args.paymentIntentID,
      },
    },
    limit: 1,
  })

  return result.docs[0] as OrderDoc | undefined
}

const syncTransactionOrderLink = async (args: {
  orderID: string | number
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  req: Parameters<NonNullable<Endpoint['handler']>>[0]
  transaction: Record<string, any>
  transactionsSlug: string
}) => {
  await args.payload.update({
    collection: args.transactionsSlug as any,
    id: args.transaction.id,
    req: args.req,
    data: {
      order: args.orderID,
      status: 'succeeded',
      paymentStatus: 'paid',
    },
  })
}

const ensureInventoryAvailable = async (args: {
  items: FlatCartItem[]
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
}) => {
  for (const item of args.items) {
    const quantity = Number(item.quantity || 0)
    if (!quantity || quantity <= 0) continue

    if (item.variant) {
      const variantID = toStringID(item.variant)
      if (!variantID) continue

      try {
        const variant = (await args.payload.findByID({
          collection: 'variants' as any,
          id: variantID,
          depth: 0,
          select: { inventory: true },
        })) as Record<string, unknown>

        const inventory = Number(variant.inventory || 0)
        if (!Number.isFinite(inventory) || inventory < quantity) {
          throw new OutOfStockError()
        }
      } catch (error) {
        if (error instanceof OutOfStockError) throw error
        throw new OutOfStockError()
      }

      continue
    }

    if (item.product) {
      const productID = toStringID(item.product)
      if (!productID) continue

      try {
        const product = (await args.payload.findByID({
          collection: 'products' as any,
          id: productID,
          depth: 0,
          select: { inventory: true },
        })) as Record<string, unknown>

        const inventory = Number(product.inventory || 0)
        if (!Number.isFinite(inventory) || inventory < quantity) {
          throw new OutOfStockError()
        }
      } catch (error) {
        if (error instanceof OutOfStockError) throw error
        throw new OutOfStockError()
      }
    }
  }
}

const decrementInventoryForItems = async (args: {
  items: FlatCartItem[]
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  req: Parameters<NonNullable<Endpoint['handler']>>[0]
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
        req: args.req,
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
        req: args.req,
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

  await ensureInventoryAvailable({
    payload: args.payload,
    items: cartItemsSnapshot,
  })

  const shippingAddress =
    safeJSONParse<Record<string, unknown>>(args.paymentIntent.metadata.shippingAddress) ||
    args.transaction.billingAddress

  const order = (await args.payload.create({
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
      stripePaymentIntentID: args.paymentIntent.id,
      stripeTaxCalculationID:
        args.paymentIntent.metadata.tax_calculation_id || args.paymentIntent.metadata.taxCalculationID,
      stripeTaxTransactionID: args.transaction.stripeTaxTransactionID,
    },
    req: args.req,
  })) as OrderDoc

  if (cartID) {
    await args.payload.update({
      collection: args.cartsSlug as any,
      id: cartID,
      req: args.req,
      data: {
        purchasedAt: new Date().toISOString(),
      },
    })
  }

  await decrementInventoryForItems({
    payload: args.payload,
    req: args.req,
    items: cartItemsSnapshot,
  })

  await syncTransactionOrderLink({
    orderID: order.id,
    payload: args.payload,
    req: args.req,
    transaction: args.transaction,
    transactionsSlug: args.transactionsSlug,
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

  const existingOrderByPaymentIntent = await findOrderByPaymentIntentID({
    ordersSlug: args.ordersSlug,
    payload: args.payload,
    paymentIntentID: args.paymentIntentID,
  })

  if (existingOrderByPaymentIntent) {
    await syncTransactionOrderLink({
      orderID: existingOrderByPaymentIntent.id,
      payload: args.payload,
      req: args.req,
      transaction,
      transactionsSlug: args.transactionsSlug,
    })

    return {
      message: 'Order already finalized.',
      orderID: toNumericID(existingOrderByPaymentIntent.id),
      paymentIntentID: args.paymentIntentID,
      status: 'succeeded',
      transactionID: toNumericID(transaction.id),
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
        req: args.req,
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

  let order: OrderDoc | null = null
  let reusedExistingOrder = false

  try {
    order = await createOrderFromPaymentIntent({
      cartsSlug: args.cartsSlug,
      customerEmail,
      ordersSlug: args.ordersSlug,
      paymentIntent,
      payload: args.payload,
      req: args.req,
      transaction,
      transactionsSlug: args.transactionsSlug,
    })
  } catch (error) {
    if (error instanceof OutOfStockError) {
      const concurrentOrder = await findOrderByPaymentIntentID({
        ordersSlug: args.ordersSlug,
        payload: args.payload,
        paymentIntentID: args.paymentIntentID,
      })

      if (concurrentOrder) {
        order = concurrentOrder
        reusedExistingOrder = true
      } else {
        await args.payload.update({
          collection: args.transactionsSlug as any,
          id: transaction.id,
          req: args.req,
          data: {
            status: 'failed',
            paymentStatus: 'paid',
          },
        })

        return {
          message: error.message,
          paymentIntentID: args.paymentIntentID,
          status: 'failed',
          transactionID: toNumericID(transaction.id),
        }
      }
    } else if (isLikelyDuplicateKeyError(error, ['stripePaymentIntentID', 'stripe_payment_intent_id'])) {
      const existingOrder = await findOrderByPaymentIntentID({
        ordersSlug: args.ordersSlug,
        payload: args.payload,
        paymentIntentID: args.paymentIntentID,
      })

      if (!existingOrder) {
        throw error
      }

      order = existingOrder
      reusedExistingOrder = true
      await syncTransactionOrderLink({
        orderID: existingOrder.id,
        payload: args.payload,
        req: args.req,
        transaction,
        transactionsSlug: args.transactionsSlug,
      })
    } else {
      throw error
    }
  }

  if (!order) {
    return {
      message: 'Unable to finalize the order.',
      paymentIntentID: args.paymentIntentID,
      status: 'failed',
      transactionID: toNumericID(transaction.id),
    }
  }

  const orderID = toStringID(order.id)

  if (!reusedExistingOrder) {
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
          req: args.req,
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
          req: args.req,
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
