import configPromise from '@payload-config'
import { headers as getHeaders } from 'next/headers'
import { getPayload } from 'payload'

export async function GET(): Promise<Response> {
  const payload = await getPayload({ config: configPromise })
  const headers = await getHeaders()
  const { user } = await payload.auth({ headers })

  if (!user?.id) {
    return Response.json({ error: 'Authentication required' }, { status: 401 })
  }

  const result = await payload.find({
    collection: 'customer-profiles',
    where: {
      user: {
        equals: user.id,
      },
    },
    limit: 1,
    overrideAccess: false,
    user,
  })

  const profile = result.docs[0]

  if (!profile) {
    return Response.json({ doc: null }, { status: 200 })
  }

  return Response.json({
    doc: {
      id: profile.id,
      customerType: profile.customerType,
      countryCode: profile.countryCode,
      vatNumber: profile.vatNumber,
      vatValidationStatus: profile.vatValidationStatus,
      vatCheckedAt: profile.vatCheckedAt,
      legalName: profile.legalName,
    },
  })
}
