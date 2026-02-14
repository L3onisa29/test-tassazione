import type { Payload } from 'payload'

type OrderLike = {
  id: number | string
  amount?: number | null
  currency?: string | null
  customerEmail?: string | null
  customer?: { email?: string | null } | number | null
  paymentMethodLabel?: string | null
}

type NotifyOrderPlacedArgs = {
  context?: {
    paymentIntentID?: string
    transactionID?: number | string
  }
  payload: Payload
  order: OrderLike
  customerEmail?: string | null
}

type OrderNotificationMode = 'mock' | 'disabled' | 'smtp'

const normalizeEmail = (value?: string | null): string => (value || '').trim().toLowerCase()

const resolveRecipient = (args: { order: OrderLike; customerEmail?: string | null }): string => {
  const explicitEmail = normalizeEmail(args.customerEmail)
  if (explicitEmail) return explicitEmail

  const orderEmail = normalizeEmail(args.order.customerEmail)
  if (orderEmail) return orderEmail

  if (args.order.customer && typeof args.order.customer === 'object') {
    const customerEmail = normalizeEmail(args.order.customer.email)
    if (customerEmail) return customerEmail
  }

  return ''
}

const getNotificationMode = (): OrderNotificationMode => {
  const mode = (process.env.ORDER_NOTIFICATION_MODE || 'mock').trim().toLowerCase()
  if (mode === 'disabled' || mode === 'smtp') return mode
  return 'mock'
}

export const notifyOrderPlaced = async (args: NotifyOrderPlacedArgs): Promise<void> => {
  const mode = getNotificationMode()
  if (mode === 'disabled') {
    return
  }

  const recipient = resolveRecipient({
    order: args.order,
    customerEmail: args.customerEmail,
  })

  if (!recipient) {
    args.payload.logger.warn(
      {
        orderID: args.order.id,
        paymentIntentID: args.context?.paymentIntentID,
        transactionID: args.context?.transactionID,
      },
      'Order notification skipped: missing recipient',
    )
    return
  }

  const eventPayload = {
    mode,
    orderID: args.order.id,
    recipient,
    amount: args.order.amount,
    currency: args.order.currency,
    paymentMethod: args.order.paymentMethodLabel,
  }

  if (mode === 'smtp') {
    args.payload.logger.info(
      eventPayload,
      'SMTP mode requested for order notifications but provider is not configured yet. Falling back to mock log.',
    )
    return
  }

  args.payload.logger.info(eventPayload, 'Order notification prepared (mock)')
}
