import { validateAddress } from '@/lib/address/google'

export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    address?: {
      addressLine1?: string
      addressLine2?: string
      city?: string
      state?: string
      postalCode?: string
      country?: string
    }
  }

  if (!body.address) {
    return Response.json({ error: 'address is required' }, { status: 400 })
  }

  const validation = await validateAddress(body.address)

  return Response.json(validation)
}
