'use client'

import { LoadingSpinner } from '@/components/LoadingSpinner'
import { useAuth } from '@/providers/Auth'
import { usePayments } from '@payloadcms/plugin-ecommerce/client/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

const POLL_INTERVALS = [2000, 4000, 6000]
const MAX_ATTEMPTS = 25

export const ConfirmOrder: React.FC = () => {
  const { confirmOrder } = usePayments()
  const { user } = useAuth()
  const searchParams = useSearchParams()
  const router = useRouter()
  const [statusText, setStatusText] = useState('Confirming payment...')

  const paymentIntentID = searchParams.get('payment_intent')
  const email = searchParams.get('email')

  useEffect(() => {
    if (!paymentIntentID) {
      router.push('/')
      return
    }

    const abortController = new AbortController()
    const { signal } = abortController

    const poll = async () => {
      let attempt = 0

      while (attempt < MAX_ATTEMPTS) {
        if (signal.aborted) return

        const result = await confirmOrder('stripe', {
          additionalData: {
            paymentIntentID,
            ...(email ? { customerEmail: email } : {}),
          },
        })

        if (signal.aborted) return

        if (
          result &&
          typeof result === 'object' &&
          'orderID' in result &&
          result.orderID &&
          Number(result.orderID) > 0
        ) {
          const guestQuery = !user && email ? `?email=${encodeURIComponent(email)}` : ''
          const thankYouQuery = `?orderID=${result.orderID}${guestQuery ? `&${guestQuery.slice(1)}` : ''}`
          router.push(`/checkout/thank-you${thankYouQuery}`)
          return
        }

        if (result && typeof result === 'object' && 'status' in result) {
          const status = String(result.status)
          if (status === 'failed' || status === 'not_found') {
            setStatusText('Payment could not be finalized automatically. Please contact support.')
            return
          }
          if (status === 'pending_webhook' || status === 'pending') {
            setStatusText('Payment received, finalizing order...')
          }
        } else {
          setStatusText('Payment received, finalizing order...')
        }

        attempt += 1
        if (attempt >= MAX_ATTEMPTS) break

        const interval = POLL_INTERVALS[Math.min(attempt - 1, POLL_INTERVALS.length - 1)] ?? 6000
        await new Promise<void>((resolve, reject) => {
          const id = setTimeout(resolve, interval)
          signal.addEventListener(
            'abort',
            () => {
              clearTimeout(id)
              reject(new DOMException('Aborted', 'AbortError'))
            },
            { once: true },
          )
        }).catch(() => {
          /* aborted, poll will exit on next check */
        })
      }

      if (!signal.aborted) {
        setStatusText('Order is still finalizing. Please refresh this page in a few seconds.')
      }
    }

    void poll()

    return () => {
      abortController.abort()
    }
  }, [confirmOrder, router, paymentIntentID, email, user])

  return (
    <div className="text-center w-full flex flex-col items-center justify-start gap-4">
      <h1 className="text-2xl">Confirming Order</h1>
      <p className="text-muted-foreground">{statusText}</p>
      <LoadingSpinner className="w-12 h-6" />
    </div>
  )
}
