import type { CollectionSlug, Payload } from 'payload'
import { STANDARD_ITALIAN_VAT_RATE } from './engine'

const roundMoney = (value: number): number => (Number.isFinite(value) ? Math.round(value) : 0)

const grossToNetAt22 = (gross: number): number =>
  roundMoney((gross * 100) / (100 + STANDARD_ITALIAN_VAT_RATE))

const netToGrossAt22 = (net: number): number =>
  roundMoney((net * (100 + STANDARD_ITALIAN_VAT_RATE)) / 100)

type CartItem = {
  product?: { id: number } | number | null
  variant?: { id: number } | number | null
  quantity?: number
}

export const computeCartTaxTotals = async (args: {
  payload: Payload
  items: CartItem[]
  currency: string
  productsSlug?: string
  variantsSlug?: string
}): Promise<{ subtotalNet: number; subtotalGross: number }> => {
  const productsSlug = (args.productsSlug ?? 'products') as CollectionSlug
  const variantsSlug = (args.variantsSlug ?? 'variants') as CollectionSlug
  const priceField = `priceIn${args.currency ?? 'EUR'}`
  const priceExcludesVatField = 'priceExcludesVat'

  let subtotalNet = 0
  let subtotalGross = 0

  for (const item of args.items) {
    const qty = item.quantity ?? 1
    if (!qty) continue

    if (item.variant) {
      const id = typeof item.variant === 'object' ? item.variant.id : item.variant
      const variant = await args.payload.findByID({
        id,
        collection: variantsSlug,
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
    } else if (item.product) {
      const id = typeof item.product === 'object' ? item.product.id : item.product
      const product = await args.payload.findByID({
        id,
        collection: productsSlug,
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

  return {
    subtotalNet: roundMoney(subtotalNet),
    subtotalGross: roundMoney(subtotalGross),
  }
}
