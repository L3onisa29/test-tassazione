import { computeCartTaxTotals } from '@/lib/tax/cartTotals'
import { calculateAndStoreTaxDecision } from '@/payments/taxPersistence'
import type { PaymentAdapter, PaymentAdapterArgs } from '@payloadcms/plugin-ecommerce/types'

export const bankTransferAdapter = (args?: PaymentAdapterArgs): PaymentAdapter => {
  return {
    name: 'bank_transfer',
    label: 'Bonifico bancario',
    group: {
      name: 'bankTransfer',
      type: 'group',
      ...(args?.groupOverrides || {}),
      admin: {
        condition: (data) => data?.paymentMethod === 'bank_transfer',
        ...(args?.groupOverrides?.admin || {}),
      },
      fields: [
        {
          name: 'reference',
          type: 'text',
          label: 'Riferimento bonifico',
        },
      ],
    },
    endpoints: [],
    initiatePayment: async ({ data, req, transactionsSlug }) => {
      const payload = req.payload
      const customerEmail = data.customerEmail
      const cart = data.cart
      const billingAddress = data.billingAddress
      const shippingAddress = data.shippingAddress
      const currency = data.currency

      if (!cart || !cart.items || cart.items.length === 0) {
        throw new Error('Cart is empty or not provided.')
      }

      const { subtotalNet, subtotalGross } = await computeCartTaxTotals({
        payload,
        items: cart.items,
        currency: currency ?? 'EUR',
      })

      const { taxDecision, taxDecisionDoc, customerContext } = await calculateAndStoreTaxDecision({
        payload,
        user: req.user,
        billingAddress,
        shippingAddress,
        subtotalNet,
        subtotalGross,
      })

      const flattenedCart = cart.items.map((item) => {
        const productID = typeof item.product === 'object' ? item.product.id : item.product
        const variantID = item.variant
          ? typeof item.variant === 'object'
            ? item.variant.id
            : item.variant
          : undefined

        const { product: _product, variant: _variant, ...customProperties } = item

        return {
          ...customProperties,
          product: productID,
          quantity: item.quantity,
          ...(variantID ? { variant: variantID } : {}),
        }
      })

      const transaction = await payload.create({
        collection: transactionsSlug as any,
        data: {
          ...(req.user ? { customer: req.user.id } : { customerEmail }),
          amount: taxDecision.total,
          billingAddress,
          cart: cart.id,
          currency: currency.toUpperCase(),
          items: flattenedCart,
          paymentMethod: 'bank_transfer',
          status: 'pending',
          bankTransfer: {
            reference: `BT-${Date.now()}`,
          },
          taxContext: {
            customerType: customerContext.customerType,
            customerCountry: customerContext.customerCountry,
            shippingCountry: (
              shippingAddress?.country ||
              billingAddress?.country ||
              ''
            ).toUpperCase(),
            vatValidationStatus: customerContext.vatValidationStatus,
            vatRate: taxDecision.vatRate,
            reasonCode: taxDecision.reasonCode,
            subtotalGross: taxDecision.subtotalGross,
            subtotalNet: taxDecision.subtotalNet,
            shippingGross: taxDecision.shippingGross,
            shippingNet: taxDecision.shippingNet,
            taxAmount: taxDecision.taxAmount,
            total: taxDecision.total,
          },
          taxDecision: taxDecisionDoc.id,
          paymentStatus: 'pending_bank_transfer',
        },
      })

      return {
        message: 'Bank transfer initiated',
        transactionID: transaction.id,
        taxDecisionID: taxDecisionDoc.id,
        total: taxDecision.total,
      }
    },
    confirmOrder: async ({
      cartsSlug = 'carts',
      data,
      ordersSlug = 'orders',
      req,
      transactionsSlug = 'transactions',
    }) => {
      const payload = req.payload
      const transactionID = data.transactionID
      const customerEmail = data.customerEmail

      if (!transactionID) {
        throw new Error('Transaction ID is required for bank transfer confirmation')
      }

      const transaction = await payload.findByID({
        collection: transactionsSlug as any,
        id: transactionID,
      })

      if (!transaction) {
        throw new Error('Transaction not found')
      }

      if (transaction.order) {
        const existingOrderID =
          typeof transaction.order === 'object' ? transaction.order.id : transaction.order
        return {
          message: 'Order already exists for this transaction',
          orderID: existingOrderID,
          transactionID: transaction.id,
        }
      }

      const cartID = typeof transaction.cart === 'object' ? transaction.cart.id : transaction.cart
      if (!cartID) {
        throw new Error('Transaction cart is missing')
      }

      const order = await payload.create({
        collection: ordersSlug as any,
        data: {
          amount: transaction.amount,
          currency: transaction.currency,
          ...(req.user ? { customer: req.user.id } : { customerEmail }),
          items: transaction.items,
          shippingAddress: transaction.billingAddress,
          status: 'processing',
          transactions: [transaction.id],
          taxDecision: transaction.taxDecision,
          taxContext: transaction.taxContext,
          fiscalSnapshot: {
            customerType: transaction.taxContext?.customerType,
            vatValidationStatus: transaction.taxContext?.vatValidationStatus,
            customerCountry: transaction.taxContext?.customerCountry,
            shippingCountry: transaction.taxContext?.shippingCountry,
          },
          paymentStatus: 'pending_bank_transfer',
          paymentMethodLabel: 'bank_transfer',
        },
      })

      await payload.update({
        id: cartID,
        collection: cartsSlug as any,
        data: {
          purchasedAt: new Date().toISOString(),
        },
      })

      await payload.update({
        id: transaction.id,
        collection: transactionsSlug as any,
        data: {
          order: order.id,
          status: 'pending',
          paymentStatus: 'pending_bank_transfer',
        },
      })

      return {
        message: 'Order created and waiting bank transfer settlement',
        orderID: order.id,
        transactionID: transaction.id,
      }
    },
  }
}

export const bankTransferAdapterClient = () => {
  return {
    name: 'bank_transfer',
    label: 'Bonifico bancario',
    initiatePayment: true,
    confirmOrder: true,
  }
}
