export async function POST(): Promise<Response> {
  return Response.json(
    {
      error:
        'Deprecated endpoint. Use /api/payments/stripe/initiate, /api/payments/stripe/confirm-order, or /api/payments/bank_transfer/* flows.',
    },
    { status: 410 },
  )
}
