import type { Payload, TypedUser } from 'payload'
import { CustomerType, VatValidationStatus } from '@/lib/tax/engine'

type MaybeString = string | null | undefined

const normalizeCountryCode = (countryCode?: MaybeString): string => (countryCode || '').trim().toUpperCase()

export type CustomerTaxContext = {
  customerType: CustomerType
  customerCountry: string
  vatValidationStatus: VatValidationStatus
  customerProfileID?: number
  vatNumber?: string
}

export const getCustomerTaxContext = async (args: {
  payload: Payload
  user?: TypedUser | null
  fallbackCountry?: MaybeString
}): Promise<CustomerTaxContext> => {
  const customerCountry = normalizeCountryCode(args.fallbackCountry)

  if (!args.user?.id) {
    return {
      customerType: 'B2C',
      customerCountry,
      vatValidationStatus: 'not_checked',
    }
  }

  const profileResult = await args.payload.find({
    collection: 'customer-profiles',
    where: {
      user: {
        equals: args.user.id,
      },
    },
    limit: 1,
  })

  const profile = profileResult.docs[0]

  if (!profile) {
    return {
      customerType: 'B2C',
      customerCountry,
      vatValidationStatus: 'not_checked',
    }
  }

  return {
    customerType: profile.customerType || 'B2C',
    customerCountry: normalizeCountryCode(profile.countryCode) || customerCountry,
    vatValidationStatus: profile.vatValidationStatus || 'not_checked',
    customerProfileID: profile.id,
    vatNumber: profile.vatNumber || undefined,
  }
}
