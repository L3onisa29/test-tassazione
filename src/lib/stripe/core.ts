import type { Endpoint, Payload } from 'payload'
import Stripe from 'stripe'

type StripeClientConfig = {
  apiVersion?: Stripe.LatestApiVersion
  appInfo?: Stripe.AppInfo
  secretKey: string
}

type MarkStripeEventArgs = {
  error?: string
  eventID: string
  payload: Payload
  paymentIntentID?: string
  source: 'sync' | 'webhook'
  status: 'completed' | 'failed' | 'processing'
  type: string
}

type ResolveOrCreateStripeCustomerArgs = {
  customerEmail: string
  payload: Payload
  req?: Parameters<NonNullable<Endpoint['handler']>>[0]
  stripe: Stripe
  user?: unknown
}

const STRIPE_EVENTS_COLLECTION = 'stripe-events'

export const getStripeClient = (config: StripeClientConfig): Stripe => {
  return new Stripe(config.secretKey, {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore - Stripe API version typing only includes latest on installed package
    apiVersion: config.apiVersion || '2025-03-31.basil',
    appInfo: config.appInfo || {
      name: 'Payload Ecommerce Tax Adapter',
      url: 'https://payloadcms.com',
    },
  })
}

export const wasStripeEventProcessed = async (args: {
  eventID: string
  payload: Payload
}): Promise<boolean> => {
  const result = await args.payload.find({
    collection: STRIPE_EVENTS_COLLECTION as any,
    where: {
      eventID: {
        equals: args.eventID,
      },
    },
    limit: 1,
  })

  return result.totalDocs > 0
}

export const markStripeEvent = async (args: MarkStripeEventArgs): Promise<void> => {
  const existing = await args.payload.find({
    collection: STRIPE_EVENTS_COLLECTION as any,
    where: {
      eventID: {
        equals: args.eventID,
      },
    },
    limit: 1,
  })

  const data = {
    error: args.error,
    eventID: args.eventID,
    paymentIntentID: args.paymentIntentID,
    processedAt: new Date().toISOString(),
    source: args.source,
    status: args.status,
    type: args.type,
  }

  if (existing.docs[0]) {
    await args.payload.update({
      collection: STRIPE_EVENTS_COLLECTION as any,
      id: existing.docs[0].id,
      data,
    })
    return
  }

  await args.payload.create({
    collection: STRIPE_EVENTS_COLLECTION as any,
    data,
  })
}

const getUserStripeCustomerID = (user?: unknown): string | undefined => {
  if (!user || typeof user !== 'object') return undefined
  const candidate = (user as { stripeCustomerID?: unknown }).stripeCustomerID
  return typeof candidate === 'string' && candidate ? candidate : undefined
}

export const resolveOrCreateStripeCustomer = async (
  args: ResolveOrCreateStripeCustomerArgs,
): Promise<Stripe.Customer> => {
  const existingStripeCustomerID = getUserStripeCustomerID(args.user)

  if (existingStripeCustomerID) {
    try {
      const customer = await args.stripe.customers.retrieve(existingStripeCustomerID)
      if (customer && !('deleted' in customer && customer.deleted)) {
        return customer as Stripe.Customer
      }
    } catch {
      // Fallback to email lookup/create.
    }
  }

  let customer = (await args.stripe.customers.list({ email: args.customerEmail, limit: 1 })).data[0]

  if (!customer?.id) {
    customer = await args.stripe.customers.create({ email: args.customerEmail })
  }

  const userID =
    args.user && typeof args.user === 'object' && 'id' in args.user
      ? (args.user as { id?: string | number }).id
      : undefined

  if (userID && customer?.id && existingStripeCustomerID !== customer.id) {
    await args.payload.update({
      collection: 'users',
      id: userID,
      data: {
        stripeCustomerID: customer.id,
      },
      ...(args.req ? { req: args.req } : {}),
    })
  }

  return customer
}
