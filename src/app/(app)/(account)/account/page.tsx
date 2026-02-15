import type { Metadata } from 'next'

import { Button } from '@/components/ui/button'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import Link from 'next/link'
import { AccountForm } from '@/components/forms/AccountForm'
import { CustomerProfileForm } from '@/components/forms/CustomerProfileForm'
import { Order } from '@/payload-types'
import { OrderItem } from '@/components/OrderItem'
import { redirect } from 'next/navigation'
import { AddressListing } from '@/components/addresses/AddressListing'
import { CreateAddressModal } from '@/components/addresses/CreateAddressModal'
import { getRequestContext } from '@/utilities/getRequestContext'

export default async function AccountPage() {
  const { payload, user } = await getRequestContext()

  let orders: Order[] | null = null

  if (!user) {
    redirect(
      `/login?warning=${encodeURIComponent('Please login to access your account settings.')}`,
    )
  }

  try {
    const ordersResult = await payload.find({
      collection: 'orders',
      limit: 5,
      sort: '-createdAt',
      user,
      overrideAccess: false,
      where: {
        customer: {
          equals: user?.id,
        },
      },
      select: {
        id: true,
        createdAt: true,
        status: true,
        paymentStatus: true,
        items: true,
        amount: true,
        currency: true,
      },
    })

    orders = ordersResult?.docs || []
  } catch (error) {
    // when deploying this template on Payload Cloud, this page needs to build before the APIs are live
    // so swallow the error here and simply render the page with fallback data where necessary
    // in production you may want to redirect to a 404  page or at least log the error somewhere
    // console.error(error)
  }

  return (
    <>
      <div className="border p-8 rounded-lg bg-primary-foreground">
        <h1 className="text-3xl font-medium mb-8">Account settings</h1>
        <AccountForm />
      </div>

      <div className="border p-8 rounded-lg bg-primary-foreground">
        <h2 className="text-3xl font-medium mb-8">Profilo fatturazione</h2>
        <CustomerProfileForm />
        <div className="mt-10 pt-10 border-t">
          <h3 className="text-2xl font-medium mb-6">Indirizzi di spedizione</h3>
          <p className="text-muted-foreground mb-6">
            Questi indirizzi vengono usati nel checkout solo quando abiliti la spedizione diversa
            dall&apos;indirizzo azienda.
          </p>
          <AddressListing />
          <div className="mt-6">
            <CreateAddressModal />
          </div>
        </div>
      </div>

      <div className=" border p-8 rounded-lg bg-primary-foreground">
        <h2 className="text-3xl font-medium mb-8">Recent Orders</h2>

        <div className="prose dark:prose-invert mb-8">
          <p>
            These are the most recent orders you have placed. Each order is associated with an
            payment. As you place more orders, they will appear in your orders list.
          </p>
        </div>

        {(!orders || !Array.isArray(orders) || orders?.length === 0) && (
          <p className="mb-8">You have no orders.</p>
        )}

        {orders && orders.length > 0 && (
          <ul className="flex flex-col gap-6 mb-8">
            {orders?.map((order, index) => (
              <li key={order.id}>
                <OrderItem order={order} />
              </li>
            ))}
          </ul>
        )}

        <Button asChild variant="default">
          <Link href="/orders">View all orders</Link>
        </Button>
      </div>
    </>
  )
}

export const metadata: Metadata = {
  description: 'Create an account or log in to your existing account.',
  openGraph: mergeOpenGraph({
    title: 'Account',
    url: '/account',
  }),
  title: 'Account',
}
