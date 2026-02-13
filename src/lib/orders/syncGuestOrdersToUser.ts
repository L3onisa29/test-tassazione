import type { Payload, PayloadRequest, Where } from 'payload'

type SyncArgs = {
  payload: Payload
  userID?: number | null
  email?: string | null
  req?: PayloadRequest
}

type SyncResult = {
  linkedOrders: number
  linkedTransactions: number
}

const normalizeEmail = (email?: string | null): string => (email || '').trim().toLowerCase()

export const syncGuestOrdersToUser = async (args: SyncArgs): Promise<SyncResult> => {
  const rawEmail = (args.email || '').trim()
  const normalizedEmail = normalizeEmail(args.email)

  if (!args.userID || !normalizedEmail) {
    return {
      linkedOrders: 0,
      linkedTransactions: 0,
    }
  }

  let linkedOrders = 0
  let linkedTransactions = 0

  const guestEmailWhere: Where =
    rawEmail && rawEmail !== normalizedEmail
      ? {
          or: [
            {
              customerEmail: {
                equals: rawEmail,
              },
            },
            {
              customerEmail: {
                equals: normalizedEmail,
              },
            },
          ],
        }
      : {
          customerEmail: {
            equals: normalizedEmail,
          },
        }

  let page = 1
  while (true) {
    const orderResults = await args.payload.find({
      collection: 'orders',
      depth: 0,
      limit: 100,
      page,
      overrideAccess: true,
      ...(args.req ? { req: args.req } : {}),
      where: {
        and: [
          guestEmailWhere,
          {
            customer: {
              exists: false,
            },
          },
        ],
      },
    })

    for (const order of orderResults.docs) {
      await args.payload.update({
        collection: 'orders',
        id: order.id,
        overrideAccess: true,
        ...(args.req ? { req: args.req } : {}),
        data: {
          customer: args.userID,
        },
      })
      linkedOrders += 1
    }

    if (page >= orderResults.totalPages) {
      break
    }
    page += 1
  }

  page = 1
  while (true) {
    const transactionResults = await args.payload.find({
      collection: 'transactions',
      depth: 0,
      limit: 100,
      page,
      overrideAccess: true,
      ...(args.req ? { req: args.req } : {}),
      where: {
        and: [
          guestEmailWhere,
          {
            customer: {
              exists: false,
            },
          },
        ],
      },
    })

    for (const transaction of transactionResults.docs) {
      await args.payload.update({
        collection: 'transactions',
        id: transaction.id,
        overrideAccess: true,
        ...(args.req ? { req: args.req } : {}),
        data: {
          customer: args.userID,
        },
      })
      linkedTransactions += 1
    }

    if (page >= transactionResults.totalPages) {
      break
    }
    page += 1
  }

  return {
    linkedOrders,
    linkedTransactions,
  }
}
