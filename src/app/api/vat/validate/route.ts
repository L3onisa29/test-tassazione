import configPromise from '@payload-config'
import { checkRole } from '@/access/utilities'
import { validateVatWithProviders } from '@/lib/vat/validator'
import { getPayload } from 'payload'
import Stripe from 'stripe'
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

  const stripe = process.env.STRIPE_SECRET_KEY
    ? new Stripe(process.env.STRIPE_SECRET_KEY, {
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore - package types only include latest API version literal
        apiVersion: '2025-03-31.basil',
      })
    : undefined

  const validation = await validateVatWithProviders({
    countryCode: body.countryCode,
    vatNumber: body.vatNumber,
    stripe,
  })

  payload.logger.info(
    {
      countryCode: validation.countryCode,
      vatNumber: validation.vatNumber,
      status: validation.status,
      providerUsed: validation.providerUsed,
      providerTraceId: validation.providerTraceId,
      error: validation.error,
      rawProviderResponse: validation.rawProviderResponse,
    },
    'VAT validation result',
  )

  let evidenceStored = false

  if (body.customerProfileID && user) {
    try {
      const profile = await payload.findByID({
        collection: 'customer-profiles',
        id: body.customerProfileID,
        overrideAccess: false,
        user,
      })
      const profileData = profile as typeof profile & {
        billingProfile?: Record<string, unknown> | null
      }

      const canUpdate =
        checkRole(['admin'], user) ||
        (profileData.user &&
          (typeof profileData.user === 'object' ? profileData.user.id : profileData.user) === user.id)

      if (canUpdate) {
        await payload.update({
          collection: 'customer-profiles',
          id: body.customerProfileID,
          overrideAccess: false,
          user,
          data: {
            vatNumber: validation.vatNumber,
            vatValidationStatus: validation.status,
            vatValidationSource: validation.providerUsed,
            vatCheckedAt: validation.checkedAt,
            billingProfile: {
              ...(profileData.billingProfile || {}),
              vatNumber: validation.vatNumber,
              vatValidationStatus: validation.status,
              vatValidationSource: validation.providerUsed,
              vatCheckedAt: validation.checkedAt,
            },
          },
        })

        evidenceStored = true
      }
    } catch (error) {
      payload.logger.warn({ err: error }, 'Unable to persist VAT validation result on profile')
    }
  }

  return Response.json({
    checkedAt: validation.checkedAt,
    countryCode: validation.countryCode,
    vatNumber: validation.vatNumber,
    normalizedVat: validation.normalizedVat,
    status: validation.status,
    isValid: validation.isValid,
    providerUsed: validation.providerUsed,
    providerTraceId: validation.providerTraceId,
    evidenceStored,
    error: validation.error,
  })
}
