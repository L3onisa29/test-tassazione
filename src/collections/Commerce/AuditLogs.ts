import type { CollectionConfig } from 'payload'
import { adminOnly } from '@/access/adminOnly'

export const AuditLogs: CollectionConfig = {
  slug: 'audit-logs',
  admin: {
    defaultColumns: ['entityType', 'entityID', 'action', 'actor', 'createdAt'],
    group: 'Ecommerce',
  },
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: adminOnly,
    update: adminOnly,
  },
  fields: [
    {
      name: 'entityType',
      type: 'text',
      required: true,
    },
    {
      name: 'entityID',
      type: 'text',
      required: true,
    },
    {
      name: 'action',
      type: 'text',
      required: true,
    },
    {
      name: 'actor',
      type: 'relationship',
      relationTo: 'users',
    },
    {
      name: 'reason',
      type: 'textarea',
    },
    {
      name: 'before',
      type: 'json',
    },
    {
      name: 'after',
      type: 'json',
    },
    {
      name: 'metadata',
      type: 'json',
    },
  ],
}
