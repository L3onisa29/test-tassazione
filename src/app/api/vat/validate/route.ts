import configPromise from '@payload-config'
import { checkRole } from '@/access/utilities'
import { validateVatNumber } from '@/lib/vat/vies'
import { getPayload } from 'payload'
import { headers as getHeaders } from 'next/headers'

export async function POST(request: Request): Promise<Response> {
  const payload = await getPayload({ config: configPromise })
  const headers = await getHeaders()
  const { user } = await payload.auth({ headers })

  const body = (await request.json().catch(() => ({}))) as {
    countryCode?: string
    vatNumber?: string
    customerProfileID?: number
  }

  if (!body.countryCode || !body.vatNumber) {
    return Response.json(
      {
        error: 'countryCode and vatNumber are required',
      },
      { status: 400 },
    )
  }

  const validation = await validateVatNumber({
    countryCode: body.countryCode,
    vatNumber: body.vatNumber,
  })

  payload.logger.info(
    {
      countryCode: validation.countryCode,
      vatNumber: validation.vatNumber,
      status: validation.status,
      error: validation.error,
      rawApiResponse: validation.rawApiResponse,
    },
    'VAT validation result',
  )

  if (body.customerProfileID && user) {
    try {
      const profile = await payload.findByID({
        collection: 'customer-profiles',
        id: body.customerProfileID,
      })

      const canUpdate =
        checkRole(['admin'], user) ||
        (profile.user && (typeof profile.user === 'object' ? profile.user.id : profile.user) === user.id)

      if (canUpdate) {
        await payload.update({
          collection: 'customer-profiles',
          id: body.customerProfileID,
          data: {
            vatNumber: validation.vatNumber,
            vatValidationStatus: validation.status,
            vatValidationSource: validation.source,
            vatCheckedAt: validation.checkedAt,
            customerType: validation.isValid ? 'B2B' : 'B2C',
            classificationSource: 'auto',
          },
        })
      }
    } catch (error) {
      payload.logger.warn({ err: error }, 'Unable to persist VAT validation result on profile')
    }
  }

  return Response.json(validation)
}
