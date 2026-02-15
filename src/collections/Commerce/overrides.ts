import type { CollectionOverride } from '@payloadcms/plugin-ecommerce/types'
import type { Field } from 'payload'

import { applyManualTaxOverride, logTaxOverrideAudit } from '@/collections/Commerce/orderHooks'
import {
  createFiscalSnapshotField,
  createPaymentStatusField,
  createStripeTaxFields,
  createTaxContextField,
  createTaxDecisionField,
} from '@/collections/Commerce/taxFields'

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
      createPaymentStatusField(),
      {
        name: 'paymentMethodLabel',
        type: 'select',
        options: [
          { label: 'Stripe Card', value: 'stripe_card' },
          { label: 'Bank Transfer', value: 'bank_transfer' },
        ],
      },
      createTaxDecisionField(),
      createTaxContextField(),
      {
        name: 'stripePaymentIntentID',
        type: 'text',
        index: true,
        unique: true,
      },
      ...createStripeTaxFields(),
      createFiscalSnapshotField(),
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
      createPaymentStatusField(),
      createTaxDecisionField(),
      createTaxContextField(),
      ...createStripeTaxFields(),
      createFiscalSnapshotField(),
    ],
  }
}
