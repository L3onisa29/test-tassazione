import { getStripeClient } from '@/lib/stripe/core'
import { syncStripePaymentIntent } from '@/lib/stripe/sync'
import configPromise from '@payload-config'
import { headers as getHeaders } from 'next/headers'
import { getPayload } from 'payload'

const ensureAuthorized = (args: { headerKey?: string | null }): boolean => {
  const configuredKey = process.env.STRIPE_SYNC_API_KEY
  if (!configuredKey) return false
  return args.headerKey === configuredKey
}

export async function POST(request: Request): Promise<Response> {
  if (!process.env.STRIPE_SECRET_KEY) {
    return Response.json({ error: 'Stripe is not configured.' }, { status: 503 })
  }

  const headers = await getHeaders()
  const hasAccess = ensureAuthorized({
    headerKey: headers.get('x-stripe-sync-key'),
  })

  if (!hasAccess) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  const payload = await getPayload({ config: configPromise })
  const body = (await request.json().catch(() => ({}))) as { paymentIntentID?: string }
  const paymentIntentID =
    typeof body.paymentIntentID === 'string' ? body.paymentIntentID.trim() : ''

  if (!paymentIntentID) {
    return Response.json({ error: 'paymentIntentID is required.' }, { status: 400 })
  }

  const stripe = getStripeClient({
    secretKey: process.env.STRIPE_SECRET_KEY,
  })

  const reqLike = { payload, user: null } as any

  try {
    const result = await syncStripePaymentIntent({
      cartsSlug: 'carts',
      ordersSlug: 'orders',
      paymentIntentID,
      payload,
      req: reqLike,
      source: 'confirm-order',
      stripe,
      transactionsSlug: 'transactions',
    })

    return Response.json(result)
  } catch (error) {
    payload.logger.error({ err: error, paymentIntentID }, 'Manual Stripe sync failed')
    return Response.json({ error: 'Unable to sync payment intent.' }, { status: 500 })
  }
}
