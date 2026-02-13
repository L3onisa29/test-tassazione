import configPromise from '@payload-config'
import { getPayload } from 'payload'

const normalizeCountry = (country?: string | null): string => (country || '').trim().toUpperCase()

type TaxContextLike = {
  customerType?: 'B2B' | 'B2C' | null
  vatValidationStatus?: 'valid' | 'invalid' | 'not_checked' | 'error' | null
  customerCountry?: string | null
  shippingCountry?: string | null
}

type FiscalSnapshotLike = {
  customerType?: 'B2B' | 'B2C' | null
  vatValidationStatus?: 'valid' | 'invalid' | 'not_checked' | 'error' | null
  customerCountry?: string | null
  shippingCountry?: string | null
  snapshotVersion?: string | null
}

const buildSnapshot = (
  existing: FiscalSnapshotLike | null | undefined,
  taxContext: TaxContextLike | null | undefined,
): FiscalSnapshotLike => {
  return {
    customerType: existing?.customerType || taxContext?.customerType || 'B2C',
    vatValidationStatus:
      existing?.vatValidationStatus || taxContext?.vatValidationStatus || 'not_checked',
    customerCountry: normalizeCountry(existing?.customerCountry || taxContext?.customerCountry || ''),
    shippingCountry: normalizeCountry(existing?.shippingCountry || taxContext?.shippingCountry || ''),
    snapshotVersion: existing?.snapshotVersion || 'v2',
  }
}

async function backfillCollection(args: {
  collection: 'orders' | 'transactions'
  payload: Awaited<ReturnType<typeof getPayload>>
}): Promise<{ scanned: number; updated: number }> {
  let page = 1
  let scanned = 0
  let updated = 0

  while (true) {
    const result = await args.payload.find({
      collection: args.collection,
      overrideAccess: true,
      limit: 100,
      page,
      depth: 0,
    })

    for (const doc of result.docs) {
      scanned += 1
      const entity = doc as typeof doc & {
        taxContext?: TaxContextLike | null
        fiscalSnapshot?: FiscalSnapshotLike | null
      }

      if (entity.fiscalSnapshot?.snapshotVersion === 'v2') {
        continue
      }

      const nextSnapshot = buildSnapshot(entity.fiscalSnapshot, entity.taxContext)

      await args.payload.update({
        collection: args.collection,
        id: entity.id,
        overrideAccess: true,
        data: {
          fiscalSnapshot: nextSnapshot,
        },
      })

      updated += 1
    }

    if (page >= result.totalPages) break
    page += 1
  }

  return { scanned, updated }
}

async function run(): Promise<void> {
  const payload = await getPayload({ config: configPromise })
  payload.logger.info('Starting fiscal snapshot backfill')

  const orders = await backfillCollection({ collection: 'orders', payload })
  const transactions = await backfillCollection({ collection: 'transactions', payload })

  payload.logger.info(
    { orders, transactions },
    'Fiscal snapshot backfill completed (no tax recalculation performed)',
  )
}

void run()
