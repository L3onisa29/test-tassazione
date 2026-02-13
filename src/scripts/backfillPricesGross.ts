import configPromise from '@payload-config'
import { getPayload, type Payload } from 'payload'

const VAT_FACTOR = 1.22

const toGross = (amount: number): number => Math.round(amount * VAT_FACTOR)

const isPriceField = (field: string, value: unknown): value is number => {
  if (!field.startsWith('priceIn')) return false
  if (field.endsWith('Enabled')) return false
  return typeof value === 'number'
}

const backfillCollection = async (payload: Payload, collection: 'products' | 'variants') => {
  let page = 1
  let scanned = 0
  let updated = 0

  while (true) {
    const result = await payload.find({
      collection,
      depth: 0,
      limit: 100,
      page,
      overrideAccess: true,
      where: {
        priceExcludesVat: {
          equals: true,
        },
      },
    })

    for (const doc of result.docs) {
      scanned += 1
      const docData = doc as unknown as Record<string, unknown>
      const data: Record<string, unknown> = {
        priceExcludesVat: false,
      }

      let hasPriceChange = false

      for (const [field, value] of Object.entries(docData)) {
        if (!isPriceField(field, value)) continue
        data[field] = toGross(value)
        hasPriceChange = true
      }

      if (!hasPriceChange) {
        continue
      }

      await payload.update({
        collection,
        id: doc.id,
        overrideAccess: true,
        data,
      })

      updated += 1
    }

    if (page >= result.totalPages) break
    page += 1
  }

  return { collection, scanned, updated }
}

async function run(): Promise<void> {
  const payload = await getPayload({ config: configPromise })
  payload.logger.info('Starting gross price backfill for deprecated priceExcludesVat records')

  const products = await backfillCollection(payload, 'products')
  const variants = await backfillCollection(payload, 'variants')

  payload.logger.info({ products, variants }, 'Gross price backfill completed')
}

void run()
