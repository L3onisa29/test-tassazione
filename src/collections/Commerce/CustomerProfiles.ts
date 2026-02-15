import type { CollectionConfig, Field } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { adminOrProfileOwner } from '@/access/adminOrProfileOwner'
import { VatValidationStatus } from '@/lib/tax/engine'

type BillingOffice = {
  addressLine1?: string | null
  addressLine2?: string | null
  city?: string | null
  state?: string | null
  postalCode?: string | null
  country?: string | null
}

type BillingProfile = {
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

const normalizeCountryCode = (countryCode?: string | null): string => (countryCode || '').trim().toUpperCase()

const mergeField = <T>(incoming: T | undefined, previous: T | undefined): T | undefined =>
  incoming === undefined ? previous : incoming

const mergeOffice = (
  previousOffice?: BillingOffice | null,
  incomingOffice?: BillingOffice | null,
): BillingOffice | undefined => {
  const addressLine1 = mergeField(incomingOffice?.addressLine1, previousOffice?.addressLine1)
  const addressLine2 = mergeField(incomingOffice?.addressLine2, previousOffice?.addressLine2)
  const city = mergeField(incomingOffice?.city, previousOffice?.city)
  const state = mergeField(incomingOffice?.state, previousOffice?.state)
  const postalCode = mergeField(incomingOffice?.postalCode, previousOffice?.postalCode)
  const country =
    normalizeCountryCode(mergeField(incomingOffice?.country, previousOffice?.country)) || undefined

  if (
    addressLine1 === undefined &&
    addressLine2 === undefined &&
    city === undefined &&
    state === undefined &&
    postalCode === undefined &&
    country === undefined
  ) {
    return undefined
  }

  return {
    addressLine1,
    addressLine2,
    city,
    state,
    postalCode,
    country,
  }
}

const officeFields = (label: string, requireCountryForB2B = false): Field => ({
  name: label,
  type: 'group',
  fields: [
    { name: 'addressLine1', type: 'text' },
    { name: 'addressLine2', type: 'text' },
    { name: 'city', type: 'text' },
    { name: 'state', type: 'text' },
    { name: 'postalCode', type: 'text' },
    {
      name: 'country',
      type: 'text',
      admin: {
        description: 'ISO 3166-1 alpha-2 (e.g. IT, FR, DE).',
      },
      validate: (value: unknown, { data }: { data?: unknown }) => {
        if (!requireCountryForB2B) return true

        const customerType = (data as { customerType?: 'B2B' | 'B2C' } | undefined)?.customerType
        const normalized = normalizeCountryCode(typeof value === 'string' ? value : undefined)
        if (customerType === 'B2B' && !normalized) {
          return 'Main office country is required for B2B profiles.'
        }
        return true
      },
    },
  ],
})

export const CustomerProfiles: CollectionConfig = {
  slug: 'customer-profiles',
  admin: {
    defaultColumns: [
      'user',
      'customerType',
      'countryCode',
      'billingProfile.vatNumber',
      'billingProfile.vatValidationStatus',
      'updatedAt',
    ],
    group: 'Ecommerce',
    useAsTitle: 'legalName',
  },
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: adminOrProfileOwner,
    update: adminOrProfileOwner,
  },
  hooks: {
    beforeValidate: [
      ({ data, originalDoc }) => {
        if (!data) return data

        const previous = (originalDoc || {}) as {
          legalName?: string | null
          countryCode?: string | null
          vatNumber?: string | null
          vatValidationStatus?: VatValidationStatus | null
          vatCheckedAt?: string | null
          vatValidationSource?: string | null
          fiscalCode?: string | null
          pec?: string | null
          sdiCode?: string | null
          billingProfile?: BillingProfile | null
        }

        const incoming = data as typeof data & {
          legalName?: string | null
          countryCode?: string | null
          vatNumber?: string | null
          vatValidationStatus?: VatValidationStatus | null
          vatCheckedAt?: string | null
          vatValidationSource?: string | null
          fiscalCode?: string | null
          pec?: string | null
          sdiCode?: string | null
          billingProfile?: BillingProfile | null
        }

        const previousBilling = previous.billingProfile || undefined
        const incomingBilling = incoming.billingProfile || undefined
        const mainOffice = mergeOffice(
          previousBilling?.companyOffices?.main,
          incomingBilling?.companyOffices?.main,
        )
        const legalOffice = mergeOffice(
          previousBilling?.companyOffices?.legal,
          incomingBilling?.companyOffices?.legal,
        )
        const operationalOffice = mergeOffice(
          previousBilling?.companyOffices?.operational,
          incomingBilling?.companyOffices?.operational,
        )

        const mainCountryFromLegacy =
          normalizeCountryCode(
            mergeField(incoming.countryCode, previous.countryCode) ||
              mergeField(incomingBilling?.companyOffices?.main?.country, undefined),
          ) || undefined

        const normalizedBilling: BillingProfile = {
          legalName:
            mergeField(incomingBilling?.legalName, previousBilling?.legalName) ??
            mergeField(incoming.legalName, previous.legalName),
          fiscalCode:
            mergeField(incomingBilling?.fiscalCode, previousBilling?.fiscalCode) ??
            mergeField(incoming.fiscalCode, previous.fiscalCode),
          vatNumber:
            mergeField(incomingBilling?.vatNumber, previousBilling?.vatNumber) ??
            mergeField(incoming.vatNumber, previous.vatNumber),
          vatValidationStatus:
            mergeField(incomingBilling?.vatValidationStatus, previousBilling?.vatValidationStatus) ??
            mergeField(incoming.vatValidationStatus, previous.vatValidationStatus),
          vatCheckedAt:
            mergeField(incomingBilling?.vatCheckedAt, previousBilling?.vatCheckedAt) ??
            mergeField(incoming.vatCheckedAt, previous.vatCheckedAt),
          vatValidationSource:
            mergeField(
              incomingBilling?.vatValidationSource,
              previousBilling?.vatValidationSource,
            ) ?? mergeField(incoming.vatValidationSource, previous.vatValidationSource),
          pec:
            mergeField(incomingBilling?.pec, previousBilling?.pec) ??
            mergeField(incoming.pec, previous.pec),
          sdiCode:
            mergeField(incomingBilling?.sdiCode, previousBilling?.sdiCode) ??
            mergeField(incoming.sdiCode, previous.sdiCode),
          companyOffices: {
            main: mainOffice || (mainCountryFromLegacy ? { country: mainCountryFromLegacy } : undefined),
            legal: legalOffice,
            operational: operationalOffice,
          },
        }

        incoming.billingProfile = normalizedBilling

        const normalizedMainCountry =
          normalizeCountryCode(normalizedBilling.companyOffices?.main?.country) || undefined
        incoming.legalName = normalizedBilling.legalName
        incoming.vatNumber = normalizedBilling.vatNumber
        incoming.vatValidationStatus = normalizedBilling.vatValidationStatus
        incoming.vatCheckedAt = normalizedBilling.vatCheckedAt
        incoming.vatValidationSource = normalizedBilling.vatValidationSource
        incoming.fiscalCode = normalizedBilling.fiscalCode
        incoming.pec = normalizedBilling.pec
        incoming.sdiCode = normalizedBilling.sdiCode
        incoming.countryCode =
          normalizedMainCountry || normalizeCountryCode(incoming.countryCode || previous.countryCode)

        return incoming
      },
    ],
  },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      unique: true,
    },
    {
      name: 'customerType',
      type: 'select',
      required: true,
      defaultValue: 'B2C',
      options: [
        { label: 'B2B', value: 'B2B' },
        { label: 'B2C', value: 'B2C' },
      ],
    },
    {
      name: 'billingProfile',
      type: 'group',
      fields: [
        { name: 'legalName', type: 'text' },
        { name: 'fiscalCode', type: 'text' },
        { name: 'vatNumber', type: 'text' },
        {
          name: 'vatValidationStatus',
          type: 'select',
          defaultValue: 'not_checked',
          options: [
            { label: 'Valid', value: 'valid' },
            { label: 'Invalid', value: 'invalid' },
            { label: 'Not checked', value: 'not_checked' },
            { label: 'Error', value: 'error' },
          ],
        },
        { name: 'vatCheckedAt', type: 'date' },
        { name: 'vatValidationSource', type: 'text' },
        { name: 'pec', type: 'text' },
        { name: 'sdiCode', type: 'text' },
        {
          name: 'companyOffices',
          type: 'group',
          fields: [
            officeFields('main', true),
            officeFields('legal'),
            officeFields('operational'),
          ],
        },
      ],
    },
    {
      name: 'legalName',
      type: 'text',
      admin: {
        description: 'Legacy mirror field. Read compatibility only.',
      },
    },
    {
      name: 'firstName',
      type: 'text',
    },
    {
      name: 'lastName',
      type: 'text',
    },
    {
      name: 'countryCode',
      type: 'text',
      required: true,
      admin: {
        description: 'Legacy mirror ISO 3166-1 alpha-2 (e.g. IT, FR, DE).',
      },
    },
    {
      name: 'vatNumber',
      type: 'text',
      admin: {
        description: 'Legacy mirror field. Read compatibility only.',
      },
    },
    {
      name: 'vatValidationStatus',
      type: 'select',
      defaultValue: 'not_checked',
      options: [
        { label: 'Valid', value: 'valid' },
        { label: 'Invalid', value: 'invalid' },
        { label: 'Not checked', value: 'not_checked' },
        { label: 'Error', value: 'error' },
      ],
      admin: {
        description: 'Legacy mirror field. Read compatibility only.',
      },
    },
    {
      name: 'vatCheckedAt',
      type: 'date',
      admin: {
        description: 'Legacy mirror field. Read compatibility only.',
      },
    },
    {
      name: 'vatValidationSource',
      type: 'text',
      admin: {
        description: 'Legacy mirror field. Read compatibility only.',
      },
    },
    {
      name: 'fiscalCode',
      type: 'text',
      admin: {
        description: 'Legacy mirror field. Read compatibility only.',
      },
    },
    {
      name: 'pec',
      type: 'text',
      admin: {
        description: 'Legacy mirror field. Read compatibility only.',
      },
    },
    {
      name: 'sdiCode',
      type: 'text',
      admin: {
        description: 'Legacy mirror field. Read compatibility only.',
      },
    },
    {
      name: 'classificationSource',
      type: 'select',
      defaultValue: 'auto',
      options: [
        {
          label: 'Automatic',
          value: 'auto',
        },
        {
          label: 'Manual override',
          value: 'manual_override',
        },
      ],
    },
  ],
}
