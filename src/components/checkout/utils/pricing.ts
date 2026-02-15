export type TaxQuote = {
  total: number
  totalAmount: number
  netAmount: number
  taxAmount: number
  taxRate: number
  isReverseCharge: boolean
  taxBehavior: 'exclusive' | 'inclusive'
  calculationId?: string
  subtotalGross: number
  subtotalNet: number
  shippingGross: number
  shippingNet: number
}

export const estimateNetFromGross = (grossAmount: number, quote: TaxQuote | null): number => {
  if (!quote) return grossAmount

  if (quote.subtotalGross > 0 && quote.subtotalNet >= 0) {
    return Math.round((grossAmount * quote.subtotalNet) / quote.subtotalGross)
  }

  return Math.round((grossAmount * 100) / 122)
}
