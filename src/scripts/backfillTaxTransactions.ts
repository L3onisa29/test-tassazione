import config from '@payload-config'
import { getPayload } from 'payload'
import { writeSucceededPaymentTaxRecord } from '@/lib/tax/persistence'

const run = async () => {
  const payload = await getPayload({ config })

  let page = 1
  let hasNextPage = true
  let written = 0

  while (hasNextPage) {
    const orders = await payload.find({
      collection: 'orders',
      limit: 100,
      page,
      depth: 0,
      sort: '-createdAt',
    })

    for (const order of orders.docs as Array<Record<string, any>>) {
      const transactions = Array.isArray(order.transactions) ? order.transactions : []
      const transactionRef = transactions[0]
      if (!transactionRef) continue

      const transactionID = typeof transactionRef === 'object' ? transactionRef.id : transactionRef
      if (!transactionID) continue

      const transaction = await payload.findByID({
        collection: 'transactions',
        id: transactionID,
        depth: 0,
      })
      const transactionData = transaction as Record<string, any>

      const paymentIntentID =
        transactionData?.stripe?.paymentIntentID ||
        order?.stripePaymentIntentID ||
        transactionData?.paymentIntentID

      if (!paymentIntentID || typeof paymentIntentID !== 'string') continue

      await writeSucceededPaymentTaxRecord({
        paymentIntent: {
          id: paymentIntentID,
          amount: order.amount || transaction.amount || 0,
          created: Math.floor(new Date(order.createdAt).getTime() / 1000),
          latest_charge: transactionData?.stripe?.chargeID,
          metadata: {
            tax_regime: order?.taxContext?.taxRegime,
            customer_country: order?.taxContext?.customerCountry,
            vat_number: order?.fiscalSnapshot?.vatNumber,
            vat_validation_status: order?.taxContext?.vatValidationStatus,
          },
        } as any,
        transaction: transactionData,
      })

      written += 1
    }

    hasNextPage = orders.hasNextPage
    page += 1
  }

  payload.logger.info({ written }, 'Backfill tax_transactions completed')
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
