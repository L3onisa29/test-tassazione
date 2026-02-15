import { db } from '@/db/client'
import { taxTransactions } from '@/db/schema/taxTransactions'
import { and, eq, gte, lte, sql } from 'drizzle-orm'

export const generateOSSQuarterlyReport = async (year: number, quarter: number) => {
  const startDate = new Date(Date.UTC(year, (quarter - 1) * 3, 1, 0, 0, 0))
  const endDate = new Date(Date.UTC(year, quarter * 3, 0, 23, 59, 59))

  const rows = await db
    .select({
      customerCountry: taxTransactions.customerCountry,
      totalSalesCents: sql<number>`SUM(${taxTransactions.subtotalAmountCents})`,
      totalVatCents: sql<number>`SUM(${taxTransactions.taxAmountCents})`,
      transactionCount: sql<number>`COUNT(*)`,
      firstTransaction: sql<string>`MIN(${taxTransactions.createdAt})`,
      lastTransaction: sql<string>`MAX(${taxTransactions.createdAt})`,
    })
    .from(taxTransactions)
    .where(
      and(
        eq(taxTransactions.taxRegime, 'oss'),
        gte(taxTransactions.createdAt, startDate.toISOString()),
        lte(taxTransactions.createdAt, endDate.toISOString()),
      ),
    )
    .groupBy(taxTransactions.customerCountry)

  const breakdown = rows.map((row) => ({
    country: row.customerCountry || '',
    total_sales_eur: (row.totalSalesCents || 0) / 100,
    total_vat_eur: (row.totalVatCents || 0) / 100,
    transaction_count: row.transactionCount || 0,
    first_transaction: row.firstTransaction,
    last_transaction: row.lastTransaction,
  }))

  return {
    quarter: `${year}-Q${quarter}`,
    period_start: startDate.toISOString(),
    period_end: endDate.toISOString(),
    breakdown_by_country: breakdown,
    total_vat_payable: breakdown.reduce((sum, row) => sum + row.total_vat_eur, 0),
  }
}

export const generateReverseChargeReport = async (startDate: string, endDate: string) => {
  return db
    .select({
      stripePaymentIntentID: taxTransactions.stripePaymentIntentID,
      customerCountry: taxTransactions.customerCountry,
      customerVatID: taxTransactions.customerVatID,
      vatValidatedAt: taxTransactions.vatValidatedAt,
      amountEur: sql<number>`ROUND(${taxTransactions.subtotalAmountCents} / 100.0, 2)`,
      createdAt: taxTransactions.createdAt,
      vatValidationResponse: taxTransactions.vatValidationResponse,
    })
    .from(taxTransactions)
    .where(
      and(
        eq(taxTransactions.taxRegime, 'reverse_charge'),
        gte(taxTransactions.createdAt, startDate),
        lte(taxTransactions.createdAt, endDate),
      ),
    )
    .orderBy(taxTransactions.createdAt)
}
