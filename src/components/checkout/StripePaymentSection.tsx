'use client'

import { CheckoutForm } from '@/components/forms/CheckoutForm'
import { Button } from '@/components/ui/button'
import type { Address } from '@/payload-types'
import { Elements } from '@stripe/react-stripe-js'
import type { StripeElementsOptions } from '@stripe/stripe-js'
import React, { useEffect } from 'react'

type Props = {
  billingAddressForStripe: Partial<Address>
  checkoutDebug: boolean
  clientSecret: string
  customerEmail: string
  onCancel: () => void
  setProcessingPayment: React.Dispatch<React.SetStateAction<boolean>>
  stripe: Parameters<typeof Elements>[0]['stripe']
  stripeElementsOptions: StripeElementsOptions
}

export const StripePaymentSection: React.FC<Props> = React.memo(
  ({
    billingAddressForStripe,
    checkoutDebug,
    clientSecret,
    customerEmail,
    onCancel,
    setProcessingPayment,
    stripe,
    stripeElementsOptions,
  }) => {
    useEffect(() => {
      if (checkoutDebug) {
        console.info('[checkout:stripe] mount', { clientSecret })
      }

      return () => {
        if (checkoutDebug) {
          console.info('[checkout:stripe] unmount', { clientSecret })
        }
      }
    }, [checkoutDebug, clientSecret])

    useEffect(() => {
      if (checkoutDebug) {
        console.info('[checkout:stripe] clientSecret changed', { clientSecret })
      }
    }, [checkoutDebug, clientSecret])

    return (
      <div className="pb-16 min-h-[360px]">
        <h2 className="font-medium text-3xl">Payment</h2>
        <Elements options={stripeElementsOptions} stripe={stripe}>
          <div className="flex flex-col gap-8">
            <CheckoutForm
              customerEmail={customerEmail}
              billingAddress={billingAddressForStripe}
              setProcessingPayment={setProcessingPayment}
            />
            <Button
              variant="ghost"
              className="self-start"
              onClick={onCancel}
            >
              Cancel payment
            </Button>
          </div>
        </Elements>
      </div>
    )
  },
)

StripePaymentSection.displayName = 'StripePaymentSection'
