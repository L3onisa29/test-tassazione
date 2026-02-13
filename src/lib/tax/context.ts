import type { Payload, TypedUser } from 'payload'
import { CustomerType, VatValidationStatus } from '@/lib/tax/engine'

type MaybeString = string | null | undefined

const normalizeCountryCode = (countryCode?: MaybeString): string => (countryCode || '').trim().toUpperCase()

export type BillingOffice = {
  addressLine1?: string | null
  addressLine2?: string | null
  city?: string | null
  state?: string | null
  postalCode?: string | null
  country?: string | null
}

export type BillingProfileContext = {
  legalName?: string | null
  fiscalCode?: string | null
  vatNumber?: string | null
  vatValidationStatus?: VatValidationStatus | null
  vatCheckedAt?: string | null
  vatValidationSource?: string | null
  pec?: string | null
  sdiCode?: string | null
  companyOffices?: {
    main?: BillingOffice | null
    legal?: BillingOffice | null
    operational?: BillingOffice | null
  } | null
}

export type CustomerTaxContext = {
  customerType: CustomerType
  customerCountry: string
  vatValidationStatus: VatValidationStatus
  customerProfileID?: number
  vatNumber?: string
  legalName?: string
  fiscalCode?: string
  pec?: string
  sdiCode?: string
  billingProfile?: BillingProfileContext
}

const pickB2BCountry = (args: {
  billingProfile?: BillingProfileContext | null
  legacyCountryCode?: MaybeString
  fallbackCountry?: MaybeString
}): string => {
  const mainCountry = normalizeCountryCode(args.billingProfile?.companyOffices?.main?.country)
  if (mainCountry) return mainCountry

  const legacyCountry = normalizeCountryCode(args.legacyCountryCode)
  if (legacyCountry) return legacyCountry

  return normalizeCountryCode(args.fallbackCountry)
}

const pickB2CCountry = (args: {
  billingProfile?: BillingProfileContext | null
  legacyCountryCode?: MaybeString
  fallbackCountry?: MaybeString
}): string => {
  const billingCountry = normalizeCountryCode(args.fallbackCountry)
  if (billingCountry) return billingCountry

  const mainCountry = normalizeCountryCode(args.billingProfile?.companyOffices?.main?.country)
  if (mainCountry) return mainCountry

  return normalizeCountryCode(args.legacyCountryCode)
}

export const getCustomerTaxContext = async (args: {
  payload: Payload
  user?: TypedUser | null
  fallbackCountry?: MaybeString
}): Promise<CustomerTaxContext> => {
  const fallbackCustomerCountry = normalizeCountryCode(args.fallbackCountry)

  if (!args.user?.id) {
    return {
      customerType: 'B2C',
      customerCountry: fallbackCustomerCountry,
      vatValidationStatus: 'not_checked',
    }
  }

  const profileResult = await args.payload.find({
    collection: 'customer-profiles',
    overrideAccess: false,
    user: args.user,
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
      customerCountry: fallbackCustomerCountry,
      vatValidationStatus: 'not_checked',
    }
  }

  const profileData = profile as typeof profile & {
    billingProfile?: BillingProfileContext | null
    fiscalCode?: string | null
    pec?: string | null
    sdiCode?: string | null
  }

  const billingProfile = (profileData.billingProfile || null) as BillingProfileContext | null
  const customerType = profileData.customerType || 'B2C'
  const customerCountry =
    customerType === 'B2B'
      ? pickB2BCountry({
          billingProfile,
          legacyCountryCode: profileData.countryCode,
          fallbackCountry: args.fallbackCountry,
        })
      : pickB2CCountry({
          billingProfile,
          legacyCountryCode: profileData.countryCode,
          fallbackCountry: args.fallbackCountry,
        })

  return {
    customerType,
    customerCountry,
    vatValidationStatus:
      billingProfile?.vatValidationStatus || profileData.vatValidationStatus || 'not_checked',
    customerProfileID: profileData.id,
    vatNumber: billingProfile?.vatNumber || profileData.vatNumber || undefined,
    legalName: billingProfile?.legalName || profileData.legalName || undefined,
    fiscalCode: billingProfile?.fiscalCode || profileData.fiscalCode || undefined,
    pec: billingProfile?.pec || profileData.pec || undefined,
    sdiCode: billingProfile?.sdiCode || profileData.sdiCode || undefined,
    billingProfile: billingProfile || undefined,
  }
}
