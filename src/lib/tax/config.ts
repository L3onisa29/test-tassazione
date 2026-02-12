/**
 * Tax configuration.
 * - catalogPricesAre: 'gross' = prezzi IVA inclusa (il totale carrello è già l'importo da addebitare, la tassa è solo per scomposizione)
 * - catalogPricesAre: 'net' = prezzi IVA esclusa (il totale carrello è netto, l'IVA va aggiunta al checkout)
 */
export const taxConfig = {
  catalogPricesAre: (process.env.TAX_CATALOG_PRICES ?? 'net') as 'gross' | 'net',
} as const
