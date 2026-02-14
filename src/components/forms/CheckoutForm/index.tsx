'use client'

import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Address } from '@/payload-types'
import { useCart, usePayments } from '@payloadcms/plugin-ecommerce/client/react'
import { PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import { useRouter } from 'next/navigation'
import React, { FormEvent, useCallback } from 'react'
import { useAuth } from '@/providers/Auth'

type Props = {
  customerEmail?: string
  billingAddress?: Partial<Address>
  setProcessingPayment: React.Dispatch<React.SetStateAction<boolean>>
}

const CheckoutFormComponent: React.FC<Props> = ({
  customerEmail,
  billingAddress,
  setProcessingPayment,
}) => {
  const stripe = useStripe()
  const elements = useElements()
  const [error, setError] = React.useState<null | string>(null)
  const [isLoading, setIsLoading] = React.useState(false)
  const [isPaymentElementReady, setPaymentElementReady] = React.useState(false)
  const router = useRouter()
  const { user } = useAuth()
  const { clearCart } = useCart()
  const { confirmOrder } = usePayments()

  const pollOrderConfirmation = useCallback(
    async (paymentIntentID: string) => {
      const startedAt = Date.now()
      const timeoutMs = 45_000
      const intervalMs = 2_000

      while (Date.now() - startedAt < timeoutMs) {
        const result = await confirmOrder('stripe', {
          additionalData: {
            paymentIntentID,
            ...(customerEmail ? { customerEmail } : {}),
          },
        })

        if (result && typeof result === 'object' && 'orderID' in result && result.orderID) {
          return result.orderID as string | number
        }

        await new Promise((resolve) => setTimeout(resolve, intervalMs))
      }

      throw new Error('Payment captured but order finalization is taking too long. Please refresh shortly.')
    },
    [confirmOrder, customerEmail],
  )

  const handleSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault()
      setIsLoading(true)
      setProcessingPayment(true)

      if (stripe && elements) {
        try {
          const paymentElement = elements.getElement('payment')
          if (!paymentElement) {
            setError('Il modulo di pagamento non è ancora caricato. Attendi qualche secondo e riprova.')
            setIsLoading(false)
            setProcessingPayment(false)
            return
          }

          const { error: submitError } = await elements.submit()
          if (submitError) {
            setError(submitError.message ?? 'Validation failed')
            setIsLoading(false)
            setProcessingPayment(false)
            return
          }

          const guestQuery = !user && customerEmail ? `?email=${encodeURIComponent(customerEmail)}` : ''
          const returnUrl = `${process.env.NEXT_PUBLIC_SERVER_URL}/checkout/confirm-order${guestQuery}`

          const { error: stripeError, paymentIntent } = await stripe.confirmPayment({
            confirmParams: {
              return_url: returnUrl,
              payment_method_data: {
                billing_details: {
                  email: customerEmail,
                  phone: billingAddress?.phone,
                  address: {
                    line1: billingAddress?.addressLine1,
                    line2: billingAddress?.addressLine2,
                    city: billingAddress?.city,
                    state: billingAddress?.state,
                    postal_code: billingAddress?.postalCode,
                    country: billingAddress?.country,
                  },
                },
              },
            },
            elements,
            redirect: 'if_required',
          })

          if (paymentIntent && paymentIntent.status === 'succeeded') {
            try {
              const orderID = await pollOrderConfirmation(paymentIntent.id)
              const redirectUrl = `/checkout/thank-you?orderID=${orderID}${guestQuery ? `&${guestQuery.slice(1)}` : ''}`

              clearCart()
              router.push(redirectUrl)
            } catch (err) {
              console.log({ err })
              const msg = err instanceof Error ? err.message : 'Something went wrong.'
              setError(`Error while confirming order: ${msg}`)
              setIsLoading(false)
            }
          }
          if (stripeError?.message) {
            setError(stripeError.message)
            setIsLoading(false)
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Something went wrong.'
          setError(`Error while submitting payment: ${msg}`)
          setIsLoading(false)
          setProcessingPayment(false)
        }
      }
    },
    [
      setProcessingPayment,
      stripe,
      elements,
      customerEmail,
      billingAddress?.phone,
      billingAddress?.addressLine1,
      billingAddress?.addressLine2,
      billingAddress?.city,
      billingAddress?.state,
      billingAddress?.postalCode,
      billingAddress?.country,
      confirmOrder,
      pollOrderConfirmation,
      clearCart,
      router,
      user,
    ],
  )

  return (
    <form onSubmit={handleSubmit}>
      {error && <Message error={error} />}
      <PaymentElement onReady={() => setPaymentElementReady(true)} />
      <div className="mt-8 flex gap-4">
        <Button
          disabled={!stripe || !isPaymentElementReady || isLoading}
          type="submit"
          variant="default"
        >
          {isLoading ? 'Loading...' : 'Pay now'}
        </Button>
      </div>
    </form>
  )
}

export const CheckoutForm = React.memo(CheckoutFormComponent)
