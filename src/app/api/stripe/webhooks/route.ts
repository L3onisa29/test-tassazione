export async function POST(request: Request): Promise<Response> {
  // Backward-compatible proxy: keep legacy endpoint working while Stripe dashboard
  // is migrated to /api/payments/stripe/webhooks.
  const body = await request.text()
  const forwardURL = new URL('/api/payments/stripe/webhooks', request.url)

  const forwardHeaders = new Headers()
  const signature = request.headers.get('stripe-signature')
  const contentType = request.headers.get('content-type')

  if (signature) {
    forwardHeaders.set('stripe-signature', signature)
  }

  if (contentType) {
    forwardHeaders.set('content-type', contentType)
  }

  const upstreamResponse = await fetch(forwardURL, {
    method: 'POST',
    headers: forwardHeaders,
    body,
  })

  const upstreamBody = await upstreamResponse.text()

  return new Response(upstreamBody, {
    status: upstreamResponse.status,
    headers: {
      'content-type': upstreamResponse.headers.get('content-type') || 'application/json',
      'X-Stripe-Webhook-Deprecated': 'true',
      'X-Stripe-Webhook-Forwarded-To': '/api/payments/stripe/webhooks',
    },
  })
}
