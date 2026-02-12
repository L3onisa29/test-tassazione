export async function POST(request: Request): Promise<Response> {
  const serverURL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'
  const url = `${serverURL}/api/payments/stripe/webhooks`

  const rawBody = await request.text()

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': request.headers.get('content-type') || 'application/json',
      ...(request.headers.get('stripe-signature')
        ? { 'stripe-signature': request.headers.get('stripe-signature') as string }
        : {}),
    },
    body: rawBody,
  })

  const text = await response.text()

  return new Response(text, {
    status: response.status,
    headers: {
      'Content-Type': response.headers.get('content-type') || 'application/json',
    },
  })
}
