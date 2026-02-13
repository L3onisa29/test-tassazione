import { syncGuestOrdersToUser } from '@/lib/orders/syncGuestOrdersToUser'
import type { CollectionAfterLoginHook } from 'payload'
import type { User } from '@/payload-types'

export const syncGuestOrdersOnLogin: CollectionAfterLoginHook<User> = async ({ req, user }) => {
  if (!user?.id || !user.email) {
    return user
  }

  const result = await syncGuestOrdersToUser({
    payload: req.payload,
    req,
    userID: user.id,
    email: user.email,
  })

  if (result.linkedOrders > 0 || result.linkedTransactions > 0) {
    req.payload.logger.info(
      { userID: user.id, ...result },
      'Linked guest orders/transactions after login',
    )
  }

  return user
}
