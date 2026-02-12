import { computeCartTaxTotals } from '@/lib/tax/cartTotals'
import { calculateAndStoreTaxDecision } from '@/payments/taxPersistence'
import type { PaymentAdapter, PaymentAdapterArgs } from '@payloadcms/plugin-ecommerce/types'
import type { Endpoint, Field } from 'payload'
import Stripe from 'stripe'

type StripeTaxAdapterArgs = PaymentAdapterArgs & {
  apiVersion?: Stripe.LatestApiVersion
  appInfo?: Stripe.AppInfo
  label?: string
  secretKey: string
  webhookSecret: string
  webhooks?: {
    checkoutCompleted?: (args: { event: Stripe.Event; stripe: Stripe }) => Promise<void>
  }
}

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

export const stripeTaxAdapter = (args: StripeTaxAdapterArgs): PaymentAdapter => {
  const label = args.label || 'Stripe Card'

  const webhooksEndpoint: Endpoint = {
    method: 'post',
    path: '/webhooks',
    handler: async (req) => {
      if (!args.webhookSecret || !args.secretKey || !req.text) {
        return Response.json({ received: true })
      }

      const stripe = new Stripe(args.secretKey, {
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore - Stripe API version typing only includes latest on installed package
        apiVersion: args.apiVersion || '2025-03-31.basil',
        appInfo: args.appInfo || {
          name: 'Payload Ecommerce Tax Adapter',
          url: 'https://payloadcms.com',
        },
      })

      const rawBody = await req.text()
      const signature = req.headers.get('stripe-signature')

      if (!signature) {
        return Response.json({ error: 'Missing stripe-signature header.' }, { status: 400 })
      }

      try {
        const event = stripe.webhooks.constructEvent(rawBody, signature, args.webhookSecret)

        if (args.webhooks?.checkoutCompleted && event.type === 'checkout.session.completed') {
          await args.webhooks.checkoutCompleted({ event, stripe })
        }
      } catch (error) {
        req.payload.logger.error({ err: error }, 'Stripe webhook signature verification failed')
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

      const stripe = new Stripe(args.secretKey, {
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore - Stripe API version typing only includes latest on installed package
        apiVersion: args.apiVersion || '2025-06-30.preview',
        appInfo: args.appInfo || {
          name: 'Payload Ecommerce Tax Adapter',
          url: 'https://payloadcms.com',
        },
      })

      const { subtotalNet, subtotalGross } = await computeCartTaxTotals({
        payload,
        items: cart.items,
        currency: currency ?? 'EUR',
      })

      const { taxDecision, taxDecisionDoc, customerContext } = await calculateAndStoreTaxDecision({
        payload,
        user: req.user,
        billingAddress,
        shippingAddress,
        subtotalNet,
        subtotalGross,
      })

      const flattenedCart = cart.items.map((item) => {
        const productID = typeof item.product === 'object' ? item.product.id : item.product
        const variantID = item.variant
          ? typeof item.variant === 'object'
            ? item.variant.id
            : item.variant
          : undefined

        const { product: _product, variant: _variant, id: _id, ...customProperties } = item

        return {
          ...customProperties,
          product: productID,
          quantity: item.quantity,
          ...(variantID ? { variant: variantID } : {}),
        }
      })

      let customer = (await stripe.customers.list({ email: customerEmail })).data[0]
      if (!customer?.id) {
        customer = await stripe.customers.create({ email: customerEmail })
      }

      const paymentIntent = await stripe.paymentIntents.create({
        amount: taxDecision.total,
        automatic_payment_methods: {
          enabled: true,
        },
        currency: currency.toLowerCase(),
        customer: customer.id,
        metadata: {
          cartID: String(cart.id),
          cartItemsSnapshot: JSON.stringify(flattenedCart),
          shippingAddress: JSON.stringify(shippingAddress || billingAddress || {}),
          taxDecisionID: String(taxDecisionDoc.id),
          taxAmount: String(taxDecision.taxAmount),
          taxRate: String(taxDecision.vatRate),
        },
      })

      const transaction = await payload.create({
        collection: transactionsSlug as any,
        data: {
          ...(req.user ? { customer: req.user.id } : { customerEmail }),
          amount: taxDecision.total,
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
          taxContext: {
            customerType: customerContext.customerType,
            customerCountry: customerContext.customerCountry,
            shippingCountry: (
              shippingAddress?.country ||
              billingAddress?.country ||
              ''
            ).toUpperCase(),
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
          taxDecision: taxDecisionDoc.id,
          paymentStatus: 'requires_payment',
        },
      })

      return {
        clientSecret: paymentIntent.client_secret || '',
        message: 'Payment initiated successfully',
        paymentIntentID: paymentIntent.id,
        taxDecisionID: taxDecisionDoc.id,
        transactionID: transaction.id,
        total: taxDecision.total,
        taxAmount: taxDecision.taxAmount,
      }
    },
    confirmOrder: async ({
      cartsSlug = 'carts',
      data,
      ordersSlug = 'orders',
      req,
      transactionsSlug = 'transactions',
    }) => {
      const payload = req.payload
      const paymentIntentID = data.paymentIntentID
      const customerEmail = data.customerEmail

      if (!paymentIntentID) {
        throw new Error('PaymentIntent ID is required')
      }

      if (!args.secretKey) {
        throw new Error('Stripe secret key is required')
      }

      const stripe = new Stripe(args.secretKey, {
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore - Stripe API version typing only includes latest on installed package
        apiVersion: args.apiVersion || '2025-03-31.basil',
        appInfo: args.appInfo || {
          name: 'Payload Ecommerce Tax Adapter',
          url: 'https://payloadcms.com',
        },
      })

      const transactionsResults = await payload.find({
        collection: transactionsSlug as any,
        where: {
          'stripe.paymentIntentID': {
            equals: paymentIntentID,
          },
        },
      })

      const transaction = transactionsResults.docs[0]

      if (!transaction) {
        throw new Error('No transaction found for the provided PaymentIntent ID')
      }

      if (transaction.order) {
        const existingOrderID =
          typeof transaction.order === 'object' ? transaction.order.id : transaction.order
        return {
          message: 'Order already confirmed',
          orderID: existingOrderID,
          transactionID: transaction.id,
        }
      }

      const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentID)
      const cartID = paymentIntent.metadata.cartID
      const cartItemsSnapshot = paymentIntent.metadata.cartItemsSnapshot
        ? JSON.parse(paymentIntent.metadata.cartItemsSnapshot)
        : undefined
      const shippingAddress = paymentIntent.metadata.shippingAddress
        ? JSON.parse(paymentIntent.metadata.shippingAddress)
        : undefined
      const taxDecisionID = paymentIntent.metadata.taxDecisionID

      if (!cartID) {
        throw new Error('Cart ID not found in the PaymentIntent metadata')
      }

      if (!cartItemsSnapshot || !Array.isArray(cartItemsSnapshot)) {
        throw new Error('Cart items snapshot not found or invalid in the PaymentIntent metadata')
      }

      const order = await payload.create({
        collection: ordersSlug as any,
        data: {
          amount: paymentIntent.amount,
          currency: paymentIntent.currency.toUpperCase(),
          ...(req.user ? { customer: req.user.id } : { customerEmail }),
          items: cartItemsSnapshot,
          shippingAddress,
          status: 'processing',
          transactions: [transaction.id],
          taxDecision: taxDecisionID ? Number(taxDecisionID) : undefined,
          taxContext: transaction.taxContext,
          fiscalSnapshot: {
            customerType: transaction.taxContext?.customerType,
            vatValidationStatus: transaction.taxContext?.vatValidationStatus,
            customerCountry: transaction.taxContext?.customerCountry,
            shippingCountry: transaction.taxContext?.shippingCountry,
          },
          paymentStatus: 'paid',
          paymentMethodLabel: 'stripe_card',
        },
      })

      const timestamp = new Date().toISOString()

      await payload.update({
        id: cartID,
        collection: cartsSlug as any,
        data: {
          purchasedAt: timestamp,
        },
      })

      await payload.update({
        id: transaction.id,
        collection: transactionsSlug as any,
        data: {
          order: order.id,
          status: 'succeeded',
          paymentStatus: 'paid',
        },
      })

      return {
        message: 'Order confirmed successfully',
        orderID: order.id,
        transactionID: transaction.id,
      }
    },
  }
}
