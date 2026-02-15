import type { CollectionConfig } from 'payload'
import { adminOnly } from '@/access/adminOnly'

export const TaxDecisions: CollectionConfig = {
  slug: 'tax-decisions',
  admin: {
    group: 'Commerce',
    defaultColumns: [
      'taxRegime',
      'customerType',
      'resolvedCustomerType',
      'customerCountry',
      'shippingCountry',
      'vatRate',
      'reasonCode',
      'createdAt',
    ],
  },
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: adminOnly,
    update: adminOnly,
  },
  fields: [
    {
      name: 'customerProfile',
      type: 'relationship',
      relationTo: 'customer-profiles',
    },
    {
      name: 'customerType',
      type: 'select',
      required: true,
      options: [
        { label: 'B2B', value: 'B2B' },
        { label: 'B2C', value: 'B2C' },
      ],
    },
    {
      name: 'resolvedCustomerType',
      type: 'select',
      options: [
        { label: 'B2B', value: 'B2B' },
        { label: 'B2C', value: 'B2C' },
      ],
    },
    {
      name: 'taxRegime',
      type: 'select',
      required: true,
      options: ['domestic', 'oss', 'reverse_charge', 'export'],
    },
    {
      name: 'customerCountry',
      type: 'text',
      required: true,
    },
    {
      name: 'shippingCountry',
      type: 'text',
      required: true,
    },
    {
      name: 'vatValidationStatus',
      type: 'select',
      options: [
        { label: 'Valid', value: 'valid' },
        { label: 'Invalid', value: 'invalid' },
        { label: 'Not checked', value: 'not_checked' },
        { label: 'Error', value: 'error' },
      ],
    },
    {
      name: 'isVatExempt',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      name: 'vatRate',
      type: 'number',
      required: true,
    },
    {
      name: 'reasonCode',
      type: 'text',
      required: true,
    },
    {
      name: 'decisionVersion',
      type: 'text',
      required: true,
    },
    {
      name: 'subtotalGross',
      type: 'number',
    },
    {
      name: 'subtotalNet',
      type: 'number',
    },
    {
      name: 'shippingGross',
      type: 'number',
    },
    {
      name: 'shippingNet',
      type: 'number',
    },
    {
      name: 'taxAmount',
      type: 'number',
    },
    {
      name: 'total',
      type: 'number',
    },
    {
      name: 'stripeCalculationID',
      type: 'text',
    },
    {
      name: 'stripeTransactionID',
      type: 'text',
    },
    {
      name: 'taxBehavior',
      type: 'select',
      options: ['inclusive', 'exclusive'],
    },
    {
      name: 'isReverseCharge',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      name: 'ossRegistrationStatus',
      type: 'select',
      options: ['active', 'missing', 'unchecked', 'not_applicable'],
    },
    {
      name: 'taxClassification',
      type: 'json',
    },
    {
      name: 'taxProvider',
      type: 'text',
    },
    {
      name: 'taxProviderVersion',
      type: 'text',
    },
  ],
}
