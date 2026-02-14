import crypto from 'crypto'

type ExportOrder = {
  id: number | string
  status?: string | null
  createdAt: string
  customerEmail?: string | null
  customer?: {
    email?: string | null
  } | number | null
  amount?: number | null
  stripeTaxCalculationID?: string | null
  stripeTaxTransactionID?: string | null
  taxContext?: {
    taxAmount?: number | null
    subtotalGross?: number | null
    shippingGross?: number | null
  } | null
  shippingAddress?: {
    firstName?: string | null
    lastName?: string | null
    company?: string | null
    addressLine1?: string | null
    addressLine2?: string | null
    city?: string | null
    state?: string | null
    postalCode?: string | null
    country?: string | null
  } | null
  fiscalSnapshot?: {
    fiscalCode?: string | null
    vatNumber?: string | null
    sdiCode?: string | null
    pec?: string | null
  } | null
  items?:
    | {
        product?: { title?: string | null; sku?: string | null } | number | null
        quantity?: number | null
        id?: string | null
      }[]
    | null
}

const CSV_HEADERS = [
  'Order Number',
  'Order Status',
  'Order Date',
  'Email (Billing)',
  'First Name (Shipping)',
  'Last Name (Shipping)',
  'Company (Shipping)',
  'Address 1&2 (Shipping)',
  'City (Shipping)',
  'State Code (Shipping)',
  'Postcode (Shipping)',
  'Country Code (Shipping)',
  '_billing_cf',
  '_billing_piva',
  '_billing_pa_code',
  '_billing_pec',
  'Order Subtotal Amount',
  'Order Shipping Amount',
  'Order Total Amount',
  'Order Total Tax Amount',
  'Stripe Tax Calculation ID',
  'Stripe Tax Transaction ID',
  'SKU',
  'Item #',
  'Item Name',
  'Quantity',
]

const formatDate = (isoDate: string): string => {
  const date = new Date(isoDate)
  const yyyy = date.getUTCFullYear()
  const mm = `${date.getUTCMonth() + 1}`.padStart(2, '0')
  const dd = `${date.getUTCDate()}`.padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

const toCsvDecimal = (amount?: number | null): string => {
  const value = typeof amount === 'number' ? amount : 0
  return (value / 100).toFixed(2).replace('.', ',')
}

const csvEscape = (value?: string | null): string => {
  const safeValue = `${value || ''}`.replace(/"/g, '""')
  return `"${safeValue}"`
}

const toLine = (values: Array<number | string | null | undefined>): string => {
  return values.map((value) => csvEscape(typeof value === 'number' ? String(value) : value || '')).join('|')
}

export const buildOrdersCsv = (orders: ExportOrder[]): { checksum: string; csv: string; rowsCount: number } => {
  const lines: string[] = []
  lines.push(toLine(CSV_HEADERS))

  for (const order of orders) {
    const items = order.items && order.items.length > 0 ? order.items : [null]

    for (const item of items) {
      const product = item?.product && typeof item.product === 'object' ? item.product : null
      const shippingAddress = order.shippingAddress
      const addressConcat = [shippingAddress?.addressLine1, shippingAddress?.addressLine2]
        .filter(Boolean)
        .join(' ')

      lines.push(
        toLine([
          String(order.id),
          order.status || '',
          formatDate(order.createdAt),
          order.customerEmail || (typeof order.customer === 'object' ? order.customer?.email || '' : ''),
          shippingAddress?.firstName || '',
          shippingAddress?.lastName || '',
          shippingAddress?.company || '',
          addressConcat,
          shippingAddress?.city || '',
          shippingAddress?.state || '',
          shippingAddress?.postalCode || '',
          shippingAddress?.country || '',
          order.fiscalSnapshot?.fiscalCode || '',
          order.fiscalSnapshot?.vatNumber || '',
          order.fiscalSnapshot?.sdiCode || '',
          order.fiscalSnapshot?.pec || '',
          toCsvDecimal(order.taxContext?.subtotalGross),
          toCsvDecimal(order.taxContext?.shippingGross),
          toCsvDecimal(order.amount),
          toCsvDecimal(order.taxContext?.taxAmount),
          order.stripeTaxCalculationID || '',
          order.stripeTaxTransactionID || '',
          product?.sku || '',
          item?.id || '',
          product?.title || '',
          item?.quantity ? String(item.quantity) : '0',
        ]),
      )
    }
  }

  const csv = lines.join('\n')
  const checksum = crypto.createHash('sha256').update(csv).digest('hex')

  return {
    checksum,
    csv,
    rowsCount: Math.max(lines.length - 1, 0),
  }
}
