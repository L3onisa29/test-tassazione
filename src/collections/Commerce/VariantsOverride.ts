import type { CollectionOverride } from '@payloadcms/plugin-ecommerce/types'

export const variantsCollectionOverride: CollectionOverride = ({ defaultCollection }) => ({
  ...defaultCollection,
  fields: [
    ...defaultCollection.fields,
    {
      name: 'priceExcludesVat',
      type: 'checkbox',
      label: 'Prezzo IVA esclusa',
      admin: {
        hidden: true,
        description: 'Campo deprecato: il catalogo usa solo prezzi IVA inclusa.',
        readOnly: true,
      },
      defaultValue: false,
    },
    {
      name: 'taxCode',
      type: 'text',
      label: 'Stripe Tax Code',
      defaultValue: 'txcd_99999999',
      admin: {
        description: 'Stripe Tax category code (example: txcd_99999999).',
      },
    },
  ],
})
