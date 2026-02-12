import type { Access } from 'payload'
import { checkRole } from '@/access/utilities'

export const adminOrProfileOwner: Access = ({ req }) => {
  if (req.user && checkRole(['admin'], req.user)) {
    return true
  }

  if (req.user?.id) {
    return {
      user: {
        equals: req.user.id,
      },
    }
  }

  return false
}
