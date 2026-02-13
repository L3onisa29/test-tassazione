import type { CollectionAfterChangeHook } from 'payload'
import type { User } from '@/payload-types'
import { syncGuestOrdersToUser } from '@/lib/orders/syncGuestOrdersToUser'

export const createCustomerProfile: CollectionAfterChangeHook<User> = async ({ doc, operation, req }) => {
  if (operation !== 'create') {
    return doc
  }

  const existing = await req.payload.find({
    collection: 'customer-profiles',
    overrideAccess: true,
    req,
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
    req,
    data: {
      user: doc.id,
      customerType: 'B2C',
      countryCode: 'IT',
      classificationSource: 'auto',
      legalName: doc.name || doc.email,
      billingProfile: {
        legalName: doc.name || doc.email,
        companyOffices: {
          main: {
            country: 'IT',
          },
        },
      },
    },
  })

  await syncGuestOrdersToUser({
    payload: req.payload,
    req,
    userID: doc.id,
    email: doc.email,
  })

  return doc
}
