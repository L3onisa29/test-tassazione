import type { Metadata } from 'next'

import { ThankYouRedirect } from '@/components/checkout/ThankYouRedirect'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import { redirect } from 'next/navigation'

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>

export default async function ThankYouPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const resolved = await searchParams
  const orderIDRaw = resolved.orderID
  const emailRaw = resolved.email

  const orderID = typeof orderIDRaw === 'string' ? orderIDRaw : ''
  const email = typeof emailRaw === 'string' ? emailRaw : undefined

  if (!orderID) {
    redirect('/')
  }

  return (
    <div className="container min-h-[90vh] flex items-center py-12">
      <ThankYouRedirect orderID={orderID} email={email} />
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Thank you for your purchase.',
  openGraph: mergeOpenGraph({
    title: 'Thank you',
    url: '/checkout/thank-you',
  }),
  title: 'Thank you',
}
