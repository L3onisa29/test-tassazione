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

  const profileData = profile as typeof profile & {
    billingProfile?: unknown
    fiscalCode?: string | null
    pec?: string | null
    sdiCode?: string | null
  }

  return Response.json({
    doc: {
      id: profileData.id,
      customerType: profileData.customerType,
      countryCode: profileData.countryCode,
      billingProfile: profileData.billingProfile || null,
      vatNumber: profileData.vatNumber,
      vatValidationStatus: profileData.vatValidationStatus,
      vatCheckedAt: profileData.vatCheckedAt,
      legalName: profileData.legalName,
      fiscalCode: profileData.fiscalCode,
      pec: profileData.pec,
      sdiCode: profileData.sdiCode,
    },
  })
}
