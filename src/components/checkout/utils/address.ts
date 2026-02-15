import type { Address } from '@/payload-types'

export type BillingProfileMainOffice = {
  addressLine1?: string | null
  addressLine2?: string | null
  city?: string | null
  state?: string | null
  postalCode?: string | null
  country?: string | null
}

export type CustomerProfileDoc = {
  id: number
  legalName?: string | null
  customerType?: 'B2B' | 'B2C' | null
  billingProfile?: {
    legalName?: string | null
    companyOffices?: {
      main?: BillingProfileMainOffice | null
    } | null
  } | null
}

export type AddressDoc = Partial<Address> & {
  id: number
  isDefault?: boolean | null
}

export type AddressFieldKey =
  | 'firstName'
  | 'lastName'
  | 'company'
  | 'addressLine1'
  | 'addressLine2'
  | 'city'
  | 'state'
  | 'postalCode'
  | 'country'
  | 'phone'

export type TaxRelevantAddress = Pick<
  Address,
  'addressLine1' | 'addressLine2' | 'city' | 'state' | 'postalCode' | 'country'
>

export const normalizeCountryCode = (value?: string | null): string => (value || '').trim().toUpperCase()

export const toNullableText = (value?: string | null): string | undefined => {
  const normalized = (value || '').trim()
  return normalized || undefined
}

export const buildOrganizationAddress = (
  profile?: CustomerProfileDoc | null,
): Partial<Address> | undefined => {
  if (!profile) return undefined

  const mainOffice = profile.billingProfile?.companyOffices?.main
  const companyName = toNullableText(profile.billingProfile?.legalName || profile.legalName)
  const addressLine1 = toNullableText(mainOffice?.addressLine1)
  const addressLine2 = toNullableText(mainOffice?.addressLine2)
  const city = toNullableText(mainOffice?.city)
  const state = toNullableText(mainOffice?.state)
  const postalCode = toNullableText(mainOffice?.postalCode)
  const country = normalizeCountryCode(mainOffice?.country)

  if (!mainOffice && !companyName) return undefined

  return {
    firstName: companyName,
    addressLine1,
    addressLine2,
    city,
    state,
    postalCode,
    country: (country || undefined) as Address['country'] | undefined,
  }
}

export const getAddressFromDoc = (doc?: Partial<Address> | null): Partial<Address> => {
  if (!doc) return {}

  return {
    title: doc.title,
    firstName: doc.firstName,
    lastName: doc.lastName,
    company: doc.company,
    addressLine1: doc.addressLine1,
    addressLine2: doc.addressLine2,
    city: doc.city,
    state: doc.state,
    postalCode: doc.postalCode,
    country: (normalizeCountryCode(doc.country) || undefined) as Address['country'] | undefined,
    phone: doc.phone,
  }
}

export const sanitizeAddressForCheckout = (address: Partial<Address>): Partial<Address> => {
  return {
    ...address,
    country: (normalizeCountryCode(address.country) || undefined) as Address['country'] | undefined,
  }
}

export const toTaxRelevantAddress = (
  address: Partial<Address>,
): Partial<TaxRelevantAddress> => ({
  addressLine1: toNullableText(address.addressLine1),
  addressLine2: toNullableText(address.addressLine2),
  city: toNullableText(address.city),
  state: toNullableText(address.state),
  postalCode: toNullableText(address.postalCode),
  country: (normalizeCountryCode(address.country) || undefined) as Address['country'] | undefined,
})

export const isAddressComplete = (address?: Partial<Address>): boolean => {
  if (!address) return false

  return Boolean(
    toNullableText(address.addressLine1) &&
      toNullableText(address.city) &&
      toNullableText(address.postalCode) &&
      normalizeCountryCode(address.country),
  )
}

export const isValidEmail = (email: string): boolean => /.+@.+\..+/.test((email || '').trim())
