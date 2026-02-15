import type { CollectionAfterChangeHook, CollectionBeforeChangeHook } from 'payload'

export const applyManualTaxOverride: CollectionBeforeChangeHook = async ({ data, originalDoc }) => {
  if (!data?.manualTaxOverride?.enabled) {
    return data
  }

  const overrideRate = data.manualTaxOverride?.vatRate

  if (typeof overrideRate !== 'number') {
    return data
  }

  const previousTaxContext = data.taxContext || originalDoc?.taxContext || {}

  data.taxContext = {
    ...previousTaxContext,
    vatRate: overrideRate,
    reasonCode: data.manualTaxOverride?.reason || 'MANUAL_OVERRIDE',
  }

  return data
}

export const logTaxOverrideAudit: CollectionAfterChangeHook = async ({ doc, previousDoc, operation, req }) => {
  if (operation !== 'update') {
    return doc
  }

  const previousRate = previousDoc?.taxContext?.vatRate
  const newRate = doc?.taxContext?.vatRate

  if (previousRate === newRate) {
    return doc
  }

  await req.payload.create({
    collection: 'audit-logs',
    req,
    data: {
      entityType: 'order',
      entityID: String(doc.id),
      action: 'tax_override',
      actor: req.user?.id,
      reason: doc.manualTaxOverride?.reason || 'Manual override',
      before: {
        vatRate: previousRate,
        reasonCode: previousDoc?.taxContext?.reasonCode,
      },
      after: {
        vatRate: newRate,
        reasonCode: doc?.taxContext?.reasonCode,
      },
    },
  })

  return doc
}
