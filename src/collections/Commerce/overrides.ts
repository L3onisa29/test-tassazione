import type { CollectionOverride } from '@payloadcms/plugin-ecommerce/types'
import type { Field } from 'payload'

import { applyManualTaxOverride, logTaxOverrideAudit } from '@/collections/Commerce/orderHooks'

type AddressFieldsOverride = (args: { defaultFields: Field[] }) => Field[]

export const addressFieldsOverride: AddressFieldsOverride = ({ defaultFields }) => {
  return [
    ...defaultFields,
    {
      name: 'isDeliverable',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      name: 'validationProvider',
      type: 'text',
    },
    {
      name: 'validationTimestamp',
      type: 'date',
    },
    {
      name: 'validationConfidence',
      type: 'select',
      options: [
        {
          label: 'High',
          value: 'high',
        },
        {
          label: 'Medium',
          value: 'medium',
        },
        {
          label: 'Low',
          value: 'low',
        },
      ],
    },
    {
      name: 'isDefault',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: 'Use this address as default in checkout.',
      },
    },
  ]
}

export const ordersCollectionOverride: CollectionOverride = ({ defaultCollection }) => {
  return {
    ...defaultCollection,
    admin: {
      ...defaultCollection.admin,
      defaultColumns: [
        'id',
        'createdAt',
        'status',
        'paymentStatus',
        'amount',
        'taxContext.vatRate',
        'taxContext.taxAmount',
      ],
    },
    hooks: {
      ...defaultCollection.hooks,
      beforeChange: [...(defaultCollection.hooks?.beforeChange || []), applyManualTaxOverride],
      afterChange: [...(defaultCollection.hooks?.afterChange || []), logTaxOverrideAudit],
    },
    fields: [
      ...defaultCollection.fields,
      {
        name: 'paymentStatus',
        type: 'select',
        defaultValue: 'requires_payment',
        options: [
          { label: 'Requires payment', value: 'requires_payment' },
          { label: 'Paid', value: 'paid' },
          { label: 'Failed', value: 'failed' },
          { label: 'Pending bank transfer', value: 'pending_bank_transfer' },
        ],
      },
      {
        name: 'paymentMethodLabel',
        type: 'select',
        options: [
          { label: 'Stripe Card', value: 'stripe_card' },
          { label: 'Bank Transfer', value: 'bank_transfer' },
        ],
      },
      {
        name: 'taxDecision',
        type: 'relationship',
        relationTo: 'tax-decisions',
      },
      {
        name: 'taxContext',
        type: 'group',
        fields: [
          { name: 'customerType', type: 'select', options: ['B2B', 'B2C'] },
          { name: 'taxRegime', type: 'select', options: ['domestic', 'oss', 'reverse_charge', 'export'] },
          { name: 'customerCountry', type: 'text' },
          { name: 'shippingCountry', type: 'text' },
          {
            name: 'vatValidationStatus',
            type: 'select',
            options: ['valid', 'invalid', 'not_checked', 'error'],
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
          { name: 'ossRegistrationStatus', type: 'select', options: ['active', 'missing', 'unchecked', 'not_applicable'] },
          { name: 'classification', type: 'json' },
          { name: 'taxBehavior', type: 'select', options: ['inclusive', 'exclusive'] },
          { name: 'taxCalculationID', type: 'text' },
          { name: 'taxTransactionID', type: 'text' },
        ],
      },
      {
        name: 'stripeTaxCalculationID',
        type: 'text',
      },
      {
        name: 'stripeTaxTransactionID',
        type: 'text',
      },
      {
        name: 'fiscalSnapshot',
        type: 'group',
        fields: [
          { name: 'customerType', type: 'select', options: ['B2B', 'B2C'] },
          { name: 'vatValidationStatus', type: 'select', options: ['valid', 'invalid', 'not_checked', 'error'] },
          { name: 'customerCountry', type: 'text' },
          { name: 'shippingCountry', type: 'text' },
          { name: 'vatNumber', type: 'text' },
          { name: 'fiscalCode', type: 'text' },
          { name: 'pec', type: 'text' },
          { name: 'sdiCode', type: 'text' },
        ],
      },
      {
        name: 'manualTaxOverride',
        type: 'group',
        fields: [
          { name: 'enabled', type: 'checkbox', defaultValue: false },
          { name: 'vatRate', type: 'number' },
          { name: 'reason', type: 'textarea' },
        ],
      },
    ],
  }
}

export const transactionsCollectionOverride: CollectionOverride = ({ defaultCollection }) => {
  return {
    ...defaultCollection,
    admin: {
      ...defaultCollection.admin,
      defaultColumns: [
        'id',
        'createdAt',
        'status',
        'paymentMethod',
        'paymentStatus',
        'amount',
        'taxContext.vatRate',
      ],
    },
    fields: [
      ...defaultCollection.fields,
      {
        name: 'paymentStatus',
        type: 'select',
        defaultValue: 'requires_payment',
        options: [
          { label: 'Requires payment', value: 'requires_payment' },
          { label: 'Paid', value: 'paid' },
          { label: 'Failed', value: 'failed' },
          { label: 'Pending bank transfer', value: 'pending_bank_transfer' },
        ],
      },
      {
        name: 'taxDecision',
        type: 'relationship',
        relationTo: 'tax-decisions',
      },
      {
        name: 'taxContext',
        type: 'group',
        fields: [
          { name: 'customerType', type: 'select', options: ['B2B', 'B2C'] },
          { name: 'taxRegime', type: 'select', options: ['domestic', 'oss', 'reverse_charge', 'export'] },
          { name: 'customerCountry', type: 'text' },
          { name: 'shippingCountry', type: 'text' },
          {
            name: 'vatValidationStatus',
            type: 'select',
            options: ['valid', 'invalid', 'not_checked', 'error'],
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
          { name: 'ossRegistrationStatus', type: 'select', options: ['active', 'missing', 'unchecked', 'not_applicable'] },
          { name: 'classification', type: 'json' },
          { name: 'taxBehavior', type: 'select', options: ['inclusive', 'exclusive'] },
          { name: 'taxCalculationID', type: 'text' },
          { name: 'taxTransactionID', type: 'text' },
        ],
      },
      {
        name: 'stripeTaxCalculationID',
        type: 'text',
      },
      {
        name: 'stripeTaxTransactionID',
        type: 'text',
      },
      {
        name: 'fiscalSnapshot',
        type: 'group',
        fields: [
          { name: 'customerType', type: 'select', options: ['B2B', 'B2C'] },
          { name: 'vatValidationStatus', type: 'select', options: ['valid', 'invalid', 'not_checked', 'error'] },
          { name: 'customerCountry', type: 'text' },
          { name: 'shippingCountry', type: 'text' },
          { name: 'vatNumber', type: 'text' },
          { name: 'fiscalCode', type: 'text' },
          { name: 'pec', type: 'text' },
          { name: 'sdiCode', type: 'text' },
        ],
      },
    ],
  }
}
