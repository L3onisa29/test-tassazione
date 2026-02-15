import type { Address } from '@/payload-types'

import { toTaxRelevantAddress } from '@/components/checkout/utils/address'

export type CartTaxFingerprintItem = {
  id: number | string
  quantity?: number | null
  variant?: unknown
}

export const getVariantID = (variant: unknown): number | string | null => {
  if (typeof variant === 'object' && variant && 'id' in variant) {
    const candidate = (variant as { id?: number | string }).id
    return typeof candidate === 'number' || typeof candidate === 'string' ? candidate : null
  }

  return typeof variant === 'number' || typeof variant === 'string' ? variant : null
}

export const buildTaxAddressFingerprint = (address: Partial<Address>): string =>
  JSON.stringify(toTaxRelevantAddress(address))

export const buildCartTaxFingerprint = (
  items: CartTaxFingerprintItem[] | undefined,
  currency: string | undefined,
): string => {
  if (!items?.length) return ''

  return JSON.stringify({
    currency: currency || 'EUR',
    items: items.map((item) => ({
      id: item.id,
      quantity: item.quantity || 0,
      variantID: getVariantID(item.variant),
    })),
  })
}
