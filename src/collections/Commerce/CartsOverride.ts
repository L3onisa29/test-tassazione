import { STANDARD_ITALIAN_VAT_RATE } from '@/lib/tax/engine'
import type { CollectionOverride } from '@payloadcms/plugin-ecommerce/types'

const roundMoney = (value: number): number => (Number.isFinite(value) ? Math.round(value) : 0)

const grossToNetAt22 = (gross: number): number =>
  roundMoney((gross * 100) / (100 + STANDARD_ITALIAN_VAT_RATE))
const netToGrossAt22 = (net: number): number =>
  roundMoney((net * (100 + STANDARD_ITALIAN_VAT_RATE)) / 100)

const PRODUCTS_SLUG = 'products'
const VARIANTS_SLUG = 'variants'

export const cartsCollectionOverride: CollectionOverride = ({ defaultCollection }) => {
  return {
    ...defaultCollection,
    fields: [
      ...defaultCollection.fields,
      {
        name: 'subtotalNet',
        type: 'number',
        admin: { hidden: true, readOnly: true },
      },
      {
        name: 'subtotalGross',
        type: 'number',
        admin: { hidden: true, readOnly: true },
      },
    ],
    hooks: {
      ...defaultCollection.hooks,
      beforeChange: [
        ...(defaultCollection.hooks?.beforeChange ?? []),
        async ({ data, req }) => {
          if (!data.items?.length) {
            data.subtotalNet = 0
            data.subtotalGross = 0
            return
          }

          const priceField = `priceIn${data.currency ?? 'EUR'}`
          let subtotalNet = 0
          let subtotalGross = 0

          for (const item of data.items) {
            const qty = item.quantity ?? 1
            if (!qty) continue

            const priceExcludesVatField = 'priceExcludesVat' as const

            if (item.variant) {
              const id = typeof item.variant === 'object' ? item.variant.id : item.variant
              const variant = await req.payload.findByID({
                id,
                collection: VARIANTS_SLUG,
                depth: 0,
                select: { [priceField]: true, [priceExcludesVatField]: true },
              })
              const price = Number((variant as unknown as Record<string, unknown>)[priceField]) || 0
              const excludesVat = Boolean(
                (variant as unknown as Record<string, unknown>)[priceExcludesVatField],
              )
              const lineTotal = price * qty

              if (excludesVat) {
                subtotalNet += lineTotal
                subtotalGross += netToGrossAt22(lineTotal)
              } else {
                subtotalGross += lineTotal
                subtotalNet += grossToNetAt22(lineTotal)
              }
            } else {
              const id = typeof item.product === 'object' ? item.product.id : item.product
              const product = await req.payload.findByID({
                id,
                collection: PRODUCTS_SLUG,
                depth: 0,
                select: { [priceField]: true, [priceExcludesVatField]: true },
              })
              const price = Number((product as unknown as Record<string, unknown>)[priceField]) || 0
              const excludesVat = Boolean(
                (product as unknown as Record<string, unknown>)[priceExcludesVatField],
              )
              const lineTotal = price * qty

              if (excludesVat) {
                subtotalNet += lineTotal
                subtotalGross += netToGrossAt22(lineTotal)
              } else {
                subtotalGross += lineTotal
                subtotalNet += grossToNetAt22(lineTotal)
              }
            }
          }

          data.subtotalNet = roundMoney(subtotalNet)
          data.subtotalGross = roundMoney(subtotalGross)
        },
      ],
    },
  }
}
