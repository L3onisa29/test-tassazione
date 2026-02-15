import type { Field } from 'payload'

const CUSTOMER_TYPE_OPTIONS = ['B2B', 'B2C'] as const
const TAX_REGIME_OPTIONS = ['domestic', 'oss', 'reverse_charge', 'export'] as const
const VAT_VALIDATION_STATUS_OPTIONS = ['valid', 'invalid', 'not_checked', 'error'] as const
const OSS_REGISTRATION_STATUS_OPTIONS = ['active', 'missing', 'unchecked', 'not_applicable'] as const
const TAX_BEHAVIOR_OPTIONS = ['inclusive', 'exclusive'] as const

export const createPaymentStatusField = (): Field => ({
  name: 'paymentStatus',
  type: 'select',
  defaultValue: 'requires_payment',
  options: [
    { label: 'Requires payment', value: 'requires_payment' },
    { label: 'Paid', value: 'paid' },
    { label: 'Failed', value: 'failed' },
    { label: 'Pending bank transfer', value: 'pending_bank_transfer' },
  ],
})

export const createTaxDecisionField = (): Field => ({
  name: 'taxDecision',
  type: 'relationship',
  relationTo: 'tax-decisions',
})

export const createTaxContextField = (): Field => ({
  name: 'taxContext',
  type: 'group',
  fields: [
    { name: 'customerType', type: 'select', options: [...CUSTOMER_TYPE_OPTIONS] },
    { name: 'taxRegime', type: 'select', options: [...TAX_REGIME_OPTIONS] },
    { name: 'customerCountry', type: 'text' },
    { name: 'shippingCountry', type: 'text' },
    {
      name: 'vatValidationStatus',
      type: 'select',
      options: [...VAT_VALIDATION_STATUS_OPTIONS],
    },
    { name: 'vatRate', type: 'number' },
    { name: 'reasonCode', type: 'text' },
    { name: 'subtotalGross', type: 'number' },
    { name: 'subtotalNet', type: 'number' },
    { name: 'shippingGross', type: 'number' },
    { name: 'shippingNet', type: 'number' },
    { name: 'taxAmount', type: 'number' },
    { name: 'total', type: 'number' },
    { name: 'isReverseCharge', type: 'checkbox' },
    { name: 'ossRegistrationStatus', type: 'select', options: [...OSS_REGISTRATION_STATUS_OPTIONS] },
    { name: 'classification', type: 'json' },
    { name: 'taxBehavior', type: 'select', options: [...TAX_BEHAVIOR_OPTIONS] },
    { name: 'taxCalculationID', type: 'text' },
    { name: 'taxTransactionID', type: 'text' },
  ],
})

export const createStripeTaxFields = (): Field[] => [
  {
    name: 'stripeTaxCalculationID',
    type: 'text',
  },
  {
    name: 'stripeTaxTransactionID',
    type: 'text',
  },
]

export const createFiscalSnapshotField = (): Field => ({
  name: 'fiscalSnapshot',
  type: 'group',
  fields: [
    { name: 'customerType', type: 'select', options: [...CUSTOMER_TYPE_OPTIONS] },
    { name: 'vatValidationStatus', type: 'select', options: [...VAT_VALIDATION_STATUS_OPTIONS] },
    { name: 'customerCountry', type: 'text' },
    { name: 'shippingCountry', type: 'text' },
    { name: 'vatNumber', type: 'text' },
    { name: 'fiscalCode', type: 'text' },
    { name: 'pec', type: 'text' },
    { name: 'sdiCode', type: 'text' },
  ],
})
