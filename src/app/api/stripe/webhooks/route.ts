export async function POST(request: Request): Promise<Response> {
  const upstreamURL = `${new URL(request.url).origin}/api/payments/stripe/webhooks`
  const rawBody = await request.text()

  try {
    const upstreamResponse = await fetch(upstreamURL, {
      method: 'POST',
      headers: {
        'Content-Type': request.headers.get('content-type') || 'application/json',
        ...(request.headers.get('stripe-signature')
          ? { 'stripe-signature': request.headers.get('stripe-signature') as string }
          : {}),
      },
      body: rawBody,
    })

    const responseBody = await upstreamResponse.text()

    return new Response(responseBody, {
      status: upstreamResponse.status,
      headers: {
        'Content-Type': upstreamResponse.headers.get('content-type') || 'application/json',
      },
    })
  } catch {
    return Response.json(
      { error: 'Unable to reach Stripe webhook handler.' },
      { status: 502 },
    )
  }
}
