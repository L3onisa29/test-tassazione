import type { CollectionAfterChangeHook } from 'payload'
import type { User } from '@/payload-types'

export const createCustomerProfile: CollectionAfterChangeHook<User> = async ({ doc, operation, req }) => {
  if (operation !== 'create') {
    return doc
  }

  const existing = await req.payload.find({
    collection: 'customer-profiles',
    overrideAccess: true,
    where: {
      user: {
        equals: doc.id,
      },
    },
    limit: 1,
  })

  if (existing.docs.length > 0) {
    return doc
  }

  await req.payload.create({
    collection: 'customer-profiles',
    overrideAccess: true,
    data: {
      user: doc.id,
      customerType: 'B2C',
      countryCode: 'IT',
      classificationSource: 'auto',
      legalName: doc.name || doc.email,
    },
  })

  return doc
}
