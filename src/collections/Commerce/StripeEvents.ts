import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'

export const StripeEvents: CollectionConfig = {
  slug: 'stripe-events',
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: adminOnly,
    update: adminOnly,
  },
  admin: {
    group: 'Ecommerce',
    useAsTitle: 'eventID',
    defaultColumns: ['eventID', 'type', 'status', 'processedAt', 'createdAt'],
  },
  fields: [
    {
      name: 'eventID',
      type: 'text',
      required: true,
      unique: true,
      index: true,
    },
    {
      name: 'type',
      type: 'text',
      required: true,
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'processing',
      options: [
        { label: 'Processing', value: 'processing' },
        { label: 'Completed', value: 'completed' },
        { label: 'Failed', value: 'failed' },
      ],
    },
    {
      name: 'source',
      type: 'select',
      options: [
        { label: 'Webhook', value: 'webhook' },
        { label: 'Sync', value: 'sync' },
      ],
      required: true,
      defaultValue: 'webhook',
    },
    {
      name: 'paymentIntentID',
      type: 'text',
      index: true,
    },
    {
      name: 'processedAt',
      type: 'date',
    },
    {
      name: 'error',
      type: 'textarea',
    },
  ],
}
