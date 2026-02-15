import type { CollectionConfig } from 'payload'
import { adminOnly } from '@/access/adminOnly'

export const Exports: CollectionConfig = {
  slug: 'exports',
  admin: {
    defaultColumns: ['type', 'rowsCount', 'filePath', 'generatedBy', 'generatedAt'],
    group: 'Ecommerce',
    useAsTitle: 'filePath',
  },
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: adminOnly,
    update: adminOnly,
  },
  fields: [
    {
      name: 'type',
      type: 'select',
      required: true,
      options: [{ label: 'CSV ERP', value: 'CSV_ERP' }],
      defaultValue: 'CSV_ERP',
    },
    {
      name: 'fromDate',
      type: 'date',
    },
    {
      name: 'toDate',
      type: 'date',
    },
    {
      name: 'statuses',
      type: 'array',
      fields: [
        {
          name: 'status',
          type: 'text',
        },
      ],
    },
    {
      name: 'rowsCount',
      type: 'number',
      required: true,
    },
    {
      name: 'checksum',
      type: 'text',
      required: true,
    },
    {
      name: 'filePath',
      type: 'text',
      required: true,
    },
    {
      name: 'generatedBy',
      type: 'relationship',
      relationTo: 'users',
      required: true,
    },
    {
      name: 'generatedAt',
      type: 'date',
      required: true,
    },
  ],
}
