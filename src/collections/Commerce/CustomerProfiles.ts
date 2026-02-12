import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { adminOrProfileOwner } from '@/access/adminOrProfileOwner'

export const CustomerProfiles: CollectionConfig = {
  slug: 'customer-profiles',
  admin: {
    defaultColumns: [
      'user',
      'customerType',
      'countryCode',
      'vatNumber',
      'vatValidationStatus',
      'updatedAt',
    ],
    group: 'Commerce',
    useAsTitle: 'legalName',
  },
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: adminOrProfileOwner,
    update: adminOrProfileOwner,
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
      name: 'legalName',
      type: 'text',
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
        description: 'ISO 3166-1 alpha-2 (e.g. IT, FR, DE).',
      },
    },
    {
      name: 'vatNumber',
      type: 'text',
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
    },
    {
      name: 'vatCheckedAt',
      type: 'date',
    },
    {
      name: 'vatValidationSource',
      type: 'text',
    },
    {
      name: 'fiscalCode',
      type: 'text',
    },
    {
      name: 'pec',
      type: 'text',
    },
    {
      name: 'sdiCode',
      type: 'text',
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
