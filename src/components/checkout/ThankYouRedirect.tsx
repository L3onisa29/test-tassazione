'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

type Props = {
  email?: string
  orderID: string
}

export const ThankYouRedirect: React.FC<Props> = ({ email, orderID }) => {
  const router = useRouter()

  useEffect(() => {
    const guestQuery = email ? `?email=${encodeURIComponent(email)}` : ''
    const target = `/orders/${orderID}${guestQuery}`

    const timer = setTimeout(() => {
      router.push(target)
    }, 1800)

    return () => {
      clearTimeout(timer)
    }
  }, [email, orderID, router])

  return (
    <div className="w-full max-w-2xl mx-auto rounded-lg border p-8 text-center space-y-4">
      <h1 className="text-3xl font-medium">Thank you for your order</h1>
      <p className="text-muted-foreground">Payment completed successfully.</p>
      <p className="text-sm text-muted-foreground">You will be redirected to order #{orderID}.</p>
    </div>
  )
}
