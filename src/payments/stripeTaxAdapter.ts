import { calculateStripeTaxForCart } from '@/lib/tax/stripeTax'
import { writeRefundTaxRecord } from '@/lib/tax/persistence'
import {
  getStripeClient,
  markStripeEvent,
  resolveOrCreateStripeCustomer,
  wasStripeEventProcessed,
} from '@/lib/stripe/core'
import { syncStripePaymentIntent } from '@/lib/stripe/sync'
import type { PaymentAdapter, PaymentAdapterArgs } from '@payloadcms/plugin-ecommerce/types'
import type { Endpoint, Field } from 'payload'
import Stripe from 'stripe'

type StripeTaxAdapterArgs = PaymentAdapterArgs & {
  apiVersion?: Stripe.LatestApiVersion
  appInfo?: Stripe.AppInfo
  label?: string
  secretKey: string
  webhookSecret: string | string[]
  webhooks?: {
    checkoutCompleted?: (args: { event: Stripe.Event; stripe: Stripe }) => Promise<void>
    paymentIntentSucceeded?: (args: {
      event: Stripe.Event
      stripe: Stripe
      req: Parameters<NonNullable<Endpoint['handler']>>[0]
    }) => Promise<void>
  }
}

type FlatCartItem = {
  id?: string | number
  product?: string | number
  quantity?: number
  variant?: string | number
  [key: string]: unknown
}

type TaxContext = {
  customerType: 'B2B' | 'B2C'
  customerCountry: string
  shippingCountry: string
  taxRegime: 'domestic' | 'oss' | 'reverse_charge' | 'export'
  vatValidationStatus: 'valid' | 'invalid' | 'not_checked' | 'error'
  vatRate: number
  reasonCode: string
  subtotalGross: number
  subtotalNet: number
  shippingGross: number
  shippingNet: number
  taxAmount: number
  total: number
  isReverseCharge: boolean
  taxBehavior: 'exclusive' | 'inclusive'
  ossRegistrationStatus: 'active' | 'missing' | 'unchecked' | 'not_applicable'
  classification: Record<string, unknown>
  taxCalculationID: string
  taxTransactionID?: string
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

const DEFAULT_TRANSACTIONS_SLUG = 'transactions'
const DEFAULT_ORDERS_SLUG = 'orders'
const DEFAULT_CARTS_SLUG = 'carts'

const baseFields = [
  {
    name: 'customerID',
    type: 'text',
    label: 'Stripe Customer ID',
  },
  {
    name: 'paymentIntentID',
    type: 'text',
    label: 'Stripe PaymentIntent ID',
  },
] as const

type GroupFieldsOverride = (args: { defaultFields: Field[] }) => Field[]

const defaultFields: GroupFieldsOverride = ({ defaultFields: initialFields }) => {
  return [...initialFields]
}

const buildStripeClient = (args: StripeTaxAdapterArgs): Stripe => {
  return getStripeClient({
    apiVersion: args.apiVersion,
    appInfo: args.appInfo,
    secretKey: args.secretKey,
  })
}

const resolveWebhookSecrets = (webhookSecret: StripeTaxAdapterArgs['webhookSecret']): string[] => {
  const values = Array.isArray(webhookSecret) ? webhookSecret : webhookSecret.split(',')
  return values.map((value) => value.trim()).filter(Boolean)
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

const toRelationID = (value: unknown): string | number | undefined => {
  if (typeof value === 'string' || typeof value === 'number') return value
  if (value && typeof value === 'object' && 'id' in value) {
    const nested = (value as { id?: string | number | null }).id
    if (typeof nested === 'string' || typeof nested === 'number') return nested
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

const flattenCart = (items: unknown[]): FlatCartItem[] => {
  return items.map((rawItem) => {
    const item = (rawItem || {}) as Record<string, unknown>

    const productID = toRelationID(item.product)
    const variantID = toRelationID(item.variant)

    const { id: _itemID, product: _product, variant: _variant, ...customProperties } = item

    return {
      ...customProperties,
      ...(productID ? { product: productID } : {}),
      ...(variantID ? { variant: variantID } : {}),
      quantity: Number(item.quantity ?? 1),
    }
  })
}

const findTransactionByPaymentIntentID = async (args: {
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  transactionsSlug: string
  paymentIntentID: string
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

const updateTransactionAndOrderState = async (args: {
  ordersSlug: string
  paymentIntentID: string
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  transactionPaymentStatus: 'failed' | 'paid' | 'pending_bank_transfer' | 'requires_payment'
  transactionStatus: 'cancelled' | 'failed' | 'pending' | 'refunded' | 'succeeded'
  transactionsSlug: string
  orderPaymentStatus?: 'failed' | 'paid' | 'pending_bank_transfer' | 'requires_payment'
  orderStatus?: 'cancelled' | 'completed' | 'processing' | 'refunded'
}) => {
  const transaction = await findTransactionByPaymentIntentID({
    payload: args.payload,
    paymentIntentID: args.paymentIntentID,
    transactionsSlug: args.transactionsSlug,
  })

  if (!transaction) return

  await args.payload.update({
    collection: args.transactionsSlug as any,
    id: transaction.id,
    data: {
      paymentStatus: args.transactionPaymentStatus,
      status: args.transactionStatus,
    },
  })

  if (!transaction.order) return

  const orderID = toNumericID(transaction.order)
  if (!orderID) return

  await args.payload.update({
    collection: args.ordersSlug as any,
    id: orderID,
    data: {
      ...(args.orderPaymentStatus ? { paymentStatus: args.orderPaymentStatus } : {}),
      ...(args.orderStatus ? { status: args.orderStatus } : {}),
    },
  })
}

const buildTaxContext = (args: {
  taxCalculation: Awaited<ReturnType<typeof calculateStripeTaxForCart>>
}): TaxContext => {
  const reasonCode = args.taxCalculation.isReverseCharge
    ? 'EU_B2B_REVERSE_CHARGE'
    : args.taxCalculation.taxRegime === 'oss'
      ? 'EU_B2C_OSS'
      : args.taxCalculation.taxRegime === 'export'
        ? 'EXPORT_NO_VAT'
        : 'STRIPE_TAX_CALCULATION'

  return {
    customerType: args.taxCalculation.customerType,
    customerCountry: args.taxCalculation.customerCountry,
    shippingCountry: args.taxCalculation.shippingCountry,
    taxRegime: args.taxCalculation.taxRegime,
    vatValidationStatus: args.taxCalculation.vatValidationStatus,
    vatRate: args.taxCalculation.taxRate,
    reasonCode,
    subtotalGross: args.taxCalculation.subtotalGross,
    subtotalNet: args.taxCalculation.subtotalNet,
    shippingGross: args.taxCalculation.shippingGross,
    shippingNet: args.taxCalculation.shippingNet,
    taxAmount: args.taxCalculation.taxAmount,
    total: args.taxCalculation.totalAmount,
    isReverseCharge: args.taxCalculation.isReverseCharge,
    taxBehavior: args.taxCalculation.taxBehavior,
    ossRegistrationStatus: args.taxCalculation.ossRegistrationStatus,
    classification: args.taxCalculation.classification as Record<string, unknown>,
    taxCalculationID: args.taxCalculation.calculationId,
  }
}

const buildFiscalSnapshot = (args: {
  taxCalculation: Awaited<ReturnType<typeof calculateStripeTaxForCart>>
}): FiscalSnapshot => {
  return {
    customerType: args.taxCalculation.customerType,
    vatValidationStatus: args.taxCalculation.vatValidationStatus,
    customerCountry: args.taxCalculation.customerCountry,
    shippingCountry: args.taxCalculation.shippingCountry,
    vatNumber: args.taxCalculation.vatNumber,
    fiscalCode: args.taxCalculation.fiscalCode,
    pec: args.taxCalculation.pec,
    sdiCode: args.taxCalculation.sdiCode,
  }
}

const createTaxDecisionDoc = async (args: {
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  taxContext: TaxContext
}) => {
  return args.payload.create({
    collection: 'tax-decisions',
    data: {
      customerType: args.taxContext.customerType,
      resolvedCustomerType: args.taxContext.customerType,
      customerCountry: args.taxContext.customerCountry,
      shippingCountry: args.taxContext.shippingCountry,
      vatValidationStatus: args.taxContext.vatValidationStatus,
      taxRegime: args.taxContext.taxRegime,
      vatRate: args.taxContext.vatRate,
      reasonCode: args.taxContext.reasonCode,
      decisionVersion: 'stripe-v1',
      isVatExempt: args.taxContext.isReverseCharge,
      subtotalGross: args.taxContext.subtotalGross,
      subtotalNet: args.taxContext.subtotalNet,
      shippingGross: args.taxContext.shippingGross,
      shippingNet: args.taxContext.shippingNet,
      taxAmount: args.taxContext.taxAmount,
      total: args.taxContext.total,
      stripeCalculationID: args.taxContext.taxCalculationID,
      taxBehavior: args.taxContext.taxBehavior,
      isReverseCharge: args.taxContext.isReverseCharge,
      ossRegistrationStatus: args.taxContext.ossRegistrationStatus,
      taxClassification: args.taxContext.classification,
      taxProvider: 'stripe',
      taxProviderVersion: '2025-03-31.basil',
    },
  })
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
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  stripe: Stripe
  paymentIntent: Stripe.PaymentIntent
  orderID?: string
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
    const message = error instanceof Error ? error.message.toLowerCase() : ''
    if (message.includes('already exists') || message.includes('duplicate')) {
      args.payload.logger.warn(
        {
          paymentIntentID: args.paymentIntent.id,
          calculationID,
        },
        'Stripe tax transaction already exists for this reference, skipping duplicate creation',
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
  payload: Parameters<NonNullable<Endpoint['handler']>>[0]['payload']
  paymentIntent: Stripe.PaymentIntent
  req: Parameters<NonNullable<Endpoint['handler']>>[0]
  taxDecisionID?: number
  transaction: Record<string, any>
  transactionsSlug: string
}) => {
  const cartID =
    toStringID(args.paymentIntent.metadata.cartID) ||
    toStringID(args.transaction.cart)

  const cartItemsSnapshot =
    safeJSONParse<FlatCartItem[]>(args.paymentIntent.metadata.cartItemsSnapshot) ||
    (Array.isArray(args.transaction.items) ? (args.transaction.items as FlatCartItem[]) : undefined)

  if (!cartItemsSnapshot || !Array.isArray(cartItemsSnapshot) || cartItemsSnapshot.length === 0) {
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
      taxDecision: args.taxDecisionID,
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

export const stripeTaxAdapter = (args: StripeTaxAdapterArgs): PaymentAdapter => {
  const label = args.label || 'Stripe Card'
  const stripeSyncV2Enabled = process.env.STRIPE_SYNC_V2 === 'true'
  const webhookSecrets = resolveWebhookSecrets(args.webhookSecret)

  const webhooksEndpoint: Endpoint = {
    method: 'post',
    path: '/webhooks',
    handler: async (req) => {
      if (webhookSecrets.length === 0 || !args.secretKey || !req.text) {
        return Response.json({ received: true })
      }

      const stripe = buildStripeClient(args)
      const rawBody = await req.text()
      const signature = req.headers.get('stripe-signature')

      if (!signature) {
        return Response.json({ error: 'Missing stripe-signature header.' }, { status: 400 })
      }

      try {
        let event: Stripe.Event | undefined
        let lastVerificationError: unknown

        for (const webhookSecret of webhookSecrets) {
          try {
            event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)
            break
          } catch (error) {
            lastVerificationError = error
          }
        }

        if (!event) {
          throw lastVerificationError
        }
        const paymentIntentID =
          'object' in event.data && event.data.object && 'id' in event.data.object
            ? String((event.data.object as { id?: string }).id || '')
            : undefined

        if (stripeSyncV2Enabled) {
          const alreadyProcessed = await wasStripeEventProcessed({
            eventID: event.id,
            payload: req.payload,
          })

          if (alreadyProcessed) {
            req.payload.logger.info(
              {
                eventID: event.id,
                eventType: event.type,
                paymentIntentID,
              },
              'Stripe event already processed. Skipping.',
            )
            return Response.json({ received: true, duplicate: true })
          }

          await markStripeEvent({
            eventID: event.id,
            payload: req.payload,
            paymentIntentID,
            source: 'webhook',
            status: 'processing',
            type: event.type,
          })
        }

        if (args.webhooks?.checkoutCompleted && event.type === 'checkout.session.completed') {
          await args.webhooks.checkoutCompleted({ event, stripe })
        }

        if (event.type === 'payment_intent.succeeded') {
          const result = await syncStripePaymentIntent({
            cartsSlug: DEFAULT_CARTS_SLUG,
            paymentIntentID: paymentIntentID || '',
            ordersSlug: DEFAULT_ORDERS_SLUG,
            payload: req.payload,
            req,
            source: 'webhook',
            stripe,
            transactionsSlug: DEFAULT_TRANSACTIONS_SLUG,
          })

          req.payload.logger.info(
            {
              eventID: event.id,
              eventType: event.type,
              orderID: result.orderID,
              paymentIntentID,
              status: result.status,
              transactionID: result.transactionID,
            },
            'Stripe webhook sync result',
          )
        }

        if (event.type === 'payment_intent.payment_failed' || event.type === 'charge.refunded') {
          req.payload.logger.info(
            {
              eventID: event.id,
              eventType: event.type,
              paymentIntentID,
            },
            'Stripe webhook observed event',
          )

          if (event.type === 'payment_intent.payment_failed') {
            await updateTransactionAndOrderState({
              ordersSlug: DEFAULT_ORDERS_SLUG,
              paymentIntentID: paymentIntentID || '',
              payload: req.payload,
              transactionPaymentStatus: 'failed',
              transactionStatus: 'failed',
              transactionsSlug: DEFAULT_TRANSACTIONS_SLUG,
              orderPaymentStatus: 'failed',
              orderStatus: 'cancelled',
            })
          }

          if (event.type === 'charge.refunded') {
            const chargeObject = event.data.object as Stripe.Charge
            const refund = chargeObject.refunds?.data?.[0]
            const refundedPaymentIntentID =
              typeof chargeObject.payment_intent === 'string'
                ? chargeObject.payment_intent
                : chargeObject.payment_intent?.id

            if (refund) {
              await writeRefundTaxRecord({
                refund,
                paymentIntentID: refundedPaymentIntentID,
                taxRegime: chargeObject.metadata?.tax_regime,
                taxAmountRefundedCents: Number(chargeObject.metadata?.tax_amount_refunded || 0),
                customerCountry: chargeObject.metadata?.customer_country,
              })
            }

            if (refundedPaymentIntentID) {
              await updateTransactionAndOrderState({
                ordersSlug: DEFAULT_ORDERS_SLUG,
                paymentIntentID: refundedPaymentIntentID,
                payload: req.payload,
                transactionPaymentStatus: 'failed',
                transactionStatus: 'refunded',
                transactionsSlug: DEFAULT_TRANSACTIONS_SLUG,
                orderPaymentStatus: 'failed',
                orderStatus: 'refunded',
              })
            }
          }
        }

        if (event.type === 'payment_intent.canceled') {
          await updateTransactionAndOrderState({
            ordersSlug: DEFAULT_ORDERS_SLUG,
            paymentIntentID: paymentIntentID || '',
            payload: req.payload,
            transactionPaymentStatus: 'failed',
            transactionStatus: 'cancelled',
            transactionsSlug: DEFAULT_TRANSACTIONS_SLUG,
            orderPaymentStatus: 'failed',
            orderStatus: 'cancelled',
          })
        }

        if (stripeSyncV2Enabled) {
          await markStripeEvent({
            eventID: event.id,
            payload: req.payload,
            paymentIntentID,
            source: 'webhook',
            status: 'completed',
            type: event.type,
          })
        }

        if (event.type === 'payment_intent.succeeded' && args.webhooks?.paymentIntentSucceeded) {
          try {
            await args.webhooks.paymentIntentSucceeded({ event, stripe, req })
          } catch (hookError) {
            req.payload.logger.warn(
              { err: hookError, eventID: event.id },
              'Custom paymentIntentSucceeded hook failed',
            )
          }
        }
      } catch (error) {
        const eventID = typeof error === 'object' && error && 'id' in error ? String(error.id) : undefined
        if (stripeSyncV2Enabled && eventID) {
          await markStripeEvent({
            error: error instanceof Error ? error.message : 'Unknown webhook error',
            eventID,
            payload: req.payload,
            source: 'webhook',
            status: 'failed',
            type: 'unknown',
          })
        }
        req.payload.logger.error(
          {
            configuredWebhookSecrets: webhookSecrets.length,
            err: error,
          },
          'Stripe webhook signature verification failed',
        )
        return Response.json({ error: 'Invalid Stripe webhook signature' }, { status: 400 })
      }

      return Response.json({ received: true })
    },
  }

  return {
    name: 'stripe',
    label,
    group: {
      name: 'stripe',
      type: 'group',
      ...args.groupOverrides,
      admin: {
        condition: (data) => data?.paymentMethod === 'stripe',
        ...args.groupOverrides?.admin,
      },
      fields:
        typeof args.groupOverrides?.fields === 'function'
          ? args.groupOverrides.fields({ defaultFields: baseFields as any })
          : defaultFields({ defaultFields: baseFields as any }),
    },
    endpoints: [webhooksEndpoint],
    initiatePayment: async ({ data, req, transactionsSlug }) => {
      const payload = req.payload
      const customerEmail = data.customerEmail
      const currency = data.currency
      const cart = data.cart
      const billingAddress = data.billingAddress
      const shippingAddress = data.shippingAddress
      const requestedPaymentIntentID =
        typeof (data as { paymentIntentID?: string }).paymentIntentID === 'string'
          ? (data as { paymentIntentID?: string }).paymentIntentID
          : undefined

      if (!customerEmail || typeof customerEmail !== 'string') {
        throw new Error('A valid customer email is required to make a purchase.')
      }

      if (!currency) {
        throw new Error('Currency is required.')
      }

      if (!cart || !cart.items || cart.items.length === 0) {
        throw new Error('Cart is empty or not provided.')
      }

      if (!args.secretKey) {
        throw new Error('Stripe secret key is required.')
      }

      const stripe = buildStripeClient(args)

      const taxCalculation = await calculateStripeTaxForCart({
        payload,
        stripe,
        user: req.user,
        currency,
        items: cart.items,
        shippingAddress,
        billingAddress,
        shippingCostCents: 0,
      })

      const taxContext = buildTaxContext({ taxCalculation })
      const fiscalSnapshot = buildFiscalSnapshot({ taxCalculation })
      const taxDecisionDoc = await createTaxDecisionDoc({
        payload,
        taxContext,
      })

      const flattenedCart = flattenCart(cart.items as unknown[])

      const customer = await resolveOrCreateStripeCustomer({
        customerEmail,
        payload,
        req,
        stripe,
        user: req.user,
      })

      const metadata: Record<string, string> = {
        cartID: String(cart.id),
        cartItemsSnapshot: JSON.stringify(flattenedCart),
        shippingAddress: JSON.stringify(shippingAddress || billingAddress || {}),
        taxDecisionID: String(taxDecisionDoc.id),
        tax_calculation_id: taxCalculation.calculationId,
        taxCalculationID: taxCalculation.calculationId,
        tax_amount: String(taxCalculation.taxAmount),
        taxAmount: String(taxCalculation.taxAmount),
        tax_rate: String(taxCalculation.taxRate),
        taxRate: String(taxCalculation.taxRate),
        is_reverse_charge: String(taxCalculation.isReverseCharge),
        tax_regime: taxCalculation.taxRegime,
        customer_country: taxCalculation.customerCountry,
        shipping_country: taxCalculation.shippingCountry,
        vat_number: taxCalculation.vatNumber || '',
        vat_validation_status: taxCalculation.vatValidationStatus,
        vat_validated_at: new Date().toISOString(),
        vat_validation_provider: 'profile_or_api',
        vat_validation_response: JSON.stringify({
          status: taxCalculation.vatValidationStatus,
          vatNumber: taxCalculation.vatNumber,
        }),
        tax_code_summary: taxCalculation.lineItems.map((item) => item.tax_code || '').join(','),
        tax_classification: JSON.stringify(taxCalculation.classification),
        oss_registration_status: taxCalculation.ossRegistrationStatus,
        taxBehavior: taxCalculation.taxBehavior,
        order_id: '',
      }

      let paymentIntent: Stripe.PaymentIntent

      if (requestedPaymentIntentID) {
        const currentPaymentIntent = await stripe.paymentIntents.retrieve(requestedPaymentIntentID)

        if (currentPaymentIntent.status === 'succeeded' || currentPaymentIntent.status === 'canceled') {
          throw new Error(
            `PaymentIntent ${requestedPaymentIntentID} cannot be updated in status ${currentPaymentIntent.status}.`,
          )
        }

        paymentIntent = await stripe.paymentIntents.update(requestedPaymentIntentID, {
          amount: taxCalculation.totalAmount,
          customer: customer.id,
          metadata,
        })

        payload.logger.info(
          {
            requestedPaymentIntentID,
            resultingPaymentIntentID: paymentIntent.id,
            status: paymentIntent.status,
            hasClientSecret: Boolean(paymentIntent.client_secret),
          },
          'Stripe PaymentIntent repriced',
        )
      } else {
        paymentIntent = await stripe.paymentIntents.create({
          amount: taxCalculation.totalAmount,
          automatic_payment_methods: {
            enabled: true,
          },
          currency: currency.toLowerCase(),
          customer: customer.id,
          metadata,
        })

        payload.logger.info(
          {
            resultingPaymentIntentID: paymentIntent.id,
            status: paymentIntent.status,
            hasClientSecret: Boolean(paymentIntent.client_secret),
          },
          'Stripe PaymentIntent created',
        )
      }

      let transaction = requestedPaymentIntentID
        ? await findTransactionByPaymentIntentID({
            payload,
            transactionsSlug: transactionsSlug as string,
            paymentIntentID: requestedPaymentIntentID,
          })
        : undefined

      if (transaction) {
        transaction = await payload.update({
          collection: transactionsSlug as any,
          id: transaction.id,
          data: {
            amount: taxCalculation.totalAmount,
            billingAddress,
            cart: cart.id,
            currency: currency.toUpperCase(),
            items: flattenedCart,
            stripe: {
              customerID: customer.id,
              paymentIntentID: paymentIntent.id,
            },
            taxContext,
            fiscalSnapshot,
            taxDecision: taxDecisionDoc.id,
            stripeTaxCalculationID: taxCalculation.calculationId,
            paymentStatus: 'requires_payment',
          },
        }) as Record<string, any>
      } else {
        transaction = (await payload.create({
          collection: transactionsSlug as any,
          data: {
            ...(req.user ? { customer: req.user.id } : { customerEmail }),
            amount: taxCalculation.totalAmount,
            billingAddress,
            cart: cart.id,
            currency: currency.toUpperCase(),
            items: flattenedCart,
            paymentMethod: 'stripe',
            status: 'pending',
            stripe: {
              customerID: customer.id,
              paymentIntentID: paymentIntent.id,
            },
            taxContext,
            fiscalSnapshot,
            taxDecision: taxDecisionDoc.id,
            stripeTaxCalculationID: taxCalculation.calculationId,
            paymentStatus: 'requires_payment',
          },
        })) as Record<string, any>
      }

      return {
        clientSecret: paymentIntent.client_secret || '',
        message: 'Payment initiated successfully',
        paymentIntentID: paymentIntent.id,
        taxDecisionID: taxDecisionDoc.id,
        transactionID: transaction.id,
        total: taxCalculation.totalAmount,
        tax: {
          regime: taxCalculation.taxRegime,
          calculationId: taxCalculation.calculationId,
          totalAmount: taxCalculation.totalAmount,
          netAmount: taxCalculation.netAmount,
          taxAmount: taxCalculation.taxAmount,
          taxRate: taxCalculation.taxRate,
          isReverseCharge: taxCalculation.isReverseCharge,
          classification: taxCalculation.classification,
          ossRegistrationStatus: taxCalculation.ossRegistrationStatus,
          validation: {
            status: taxCalculation.vatValidationStatus,
            vatNumber: taxCalculation.vatNumber,
          },
          persistenceStatus: 'pending_webhook',
          taxBehavior: taxCalculation.taxBehavior,
          subtotalGross: taxCalculation.subtotalGross,
          subtotalNet: taxCalculation.subtotalNet,
          shippingGross: taxCalculation.shippingGross,
          shippingNet: taxCalculation.shippingNet,
        },
      }
    },
    confirmOrder: async ({
      data,
      req,
      transactionsSlug = DEFAULT_TRANSACTIONS_SLUG,
    }) => {
      const payload = req.payload
      const paymentIntentID = data.paymentIntentID

      if (!paymentIntentID || typeof paymentIntentID !== 'string') {
        throw new Error('PaymentIntent ID is required')
      }

      if (!args.secretKey) {
        throw new Error('Stripe secret key is required')
      }

      const transaction = await findTransactionByPaymentIntentID({
        payload,
        transactionsSlug,
        paymentIntentID,
      })

      if (!transaction) {
        throw new Error('No transaction found for the provided PaymentIntent ID')
      }

      if (transaction.order) {
        const existingOrderID = toNumericID(transaction.order) ?? 0
        return {
          message: 'Order confirmed',
          orderID: existingOrderID,
          transactionID: 0,
          status: 'completed',
        }
      }

      const stripe = buildStripeClient(args)

      if (stripeSyncV2Enabled) {
        const result = await syncStripePaymentIntent({
          cartsSlug: DEFAULT_CARTS_SLUG,
          customerEmail: typeof data.customerEmail === 'string' ? data.customerEmail : undefined,
          ordersSlug: DEFAULT_ORDERS_SLUG,
          paymentIntentID,
          payload,
          req,
          source: 'confirm-order',
          stripe,
          transactionsSlug: transactionsSlug as string,
        })

        return {
          message: result.message,
          orderID: result.orderID || 0,
          transactionID: result.transactionID || 0,
          paymentIntentID,
          status: result.status,
        }
      }

      const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentID)

      return {
        message:
          paymentIntent.status === 'succeeded'
            ? 'Payment received. Waiting for webhook order finalization.'
            : 'Payment not completed yet.',
        orderID: 0,
        transactionID: 0,
        paymentIntentID,
        status: paymentIntent.status,
      }
    },
  }
}
