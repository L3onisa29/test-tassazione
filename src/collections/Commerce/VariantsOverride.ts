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
        description:
          "Se spuntato, il prezzo è netto e l'IVA verrà aggiunta al checkout. Di default il prezzo è IVA inclusa.",
      },
      defaultValue: false,
    },
  ],
})
