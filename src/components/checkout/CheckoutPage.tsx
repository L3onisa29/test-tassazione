'use client'

import { Media } from '@/components/Media'
import { Message } from '@/components/Message'
import { Price } from '@/components/Price'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/providers/Auth'
import { useTheme } from '@/providers/Theme'
import { Elements } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react'

import { cssVariables } from '@/cssVariables'
import { CheckoutForm } from '@/components/forms/CheckoutForm'
import { useAddresses, useCart, usePayments } from '@payloadcms/plugin-ecommerce/client/react'
import { CheckoutAddresses } from '@/components/checkout/CheckoutAddresses'
import { CreateAddressModal } from '@/components/addresses/CreateAddressModal'
import { Address } from '@/payload-types'
import { Checkbox } from '@/components/ui/checkbox'
import { AddressItem } from '@/components/addresses/AddressItem'
import { toast } from 'sonner'
import { LoadingSpinner } from '@/components/LoadingSpinner'

const apiKey = `${process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY}`
const stripe = loadStripe(apiKey)

type TaxQuote = {
  vatRate: number
  taxAmount: number
  total: number
  reasonCode: string
  vatValidationStatus?: string
  isB2BBlocked?: boolean
}

type CustomerProfile = {
  id: number
  customerType?: 'B2B' | 'B2C' | null
}

export const CheckoutPage: React.FC = () => {
  const { user } = useAuth()
  const router = useRouter()
  const { cart, clearCart } = useCart()
  const [error, setError] = useState<null | string>(null)
  const { theme } = useTheme()
  const [paymentData, setPaymentData] = useState<null | Record<string, unknown>>(null)
  const { initiatePayment, confirmOrder } = usePayments()
  const { addresses } = useAddresses()
  const [shippingAddress, setShippingAddress] = useState<Partial<Address>>()
  const [billingAddress, setBillingAddress] = useState<Partial<Address>>()
  const [billingAddressSameAsShipping, setBillingAddressSameAsShipping] = useState(true)
  const [isProcessingPayment, setProcessingPayment] = useState(false)
  const [taxQuote, setTaxQuote] = useState<TaxQuote | null>(null)
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null)
  const [checkoutCustomerType, setCheckoutCustomerType] = useState<'B2C' | 'B2B' | null>(null)

  const cartIsEmpty = !cart || !cart.items || !cart.items.length

  const effectiveShippingAddress = useMemo(() => {
    return billingAddressSameAsShipping ? billingAddress : shippingAddress
  }, [billingAddressSameAsShipping, billingAddress, shippingAddress])

  const effectiveCustomerType =
    checkoutCustomerType ?? customerProfile?.customerType ?? 'B2C'

  const canGoToPayment = Boolean(
    user &&
    billingAddress &&
    effectiveShippingAddress &&
    !taxQuote?.isB2BBlocked,
  )
  const stripeClientSecret =
    typeof paymentData?.clientSecret === 'string' ? paymentData.clientSecret : ''

  const stripeElementsOptions = useMemo(
    () =>
      stripeClientSecret
        ? {
            appearance: {
              theme: 'stripe' as const,
              variables: {
                borderRadius: '6px',
                colorPrimary: '#858585',
                gridColumnSpacing: '20px',
                gridRowSpacing: '20px',
                colorBackground: theme === 'dark' ? '#0a0a0a' : cssVariables.colors.base0,
                colorDanger: cssVariables.colors.error500,
                colorDangerText: cssVariables.colors.error500,
                colorIcon:
                  theme === 'dark' ? cssVariables.colors.base0 : cssVariables.colors.base1000,
                colorText: theme === 'dark' ? '#858585' : cssVariables.colors.base1000,
                colorTextPlaceholder: '#858585',
                fontFamily: 'Geist, sans-serif',
                fontSizeBase: '16px',
                fontWeightBold: '600',
                fontWeightNormal: '500',
                spacingUnit: '4px',
              },
            },
            clientSecret: stripeClientSecret,
          }
        : null,
    [stripeClientSecret, theme],
  )

  useEffect(() => {
    if (!billingAddress && addresses && addresses.length > 0) {
      const defaultAddress = addresses[0]
      if (defaultAddress) {
        setBillingAddress(defaultAddress)
      }
    }
  }, [addresses, billingAddress])

  useEffect(() => {
    if (!user) return

    const fetchProfile = async () => {
      try {
        const response = await fetch('/api/customer-profiles/me', { credentials: 'include' })
        if (response.ok) {
          const json = (await response.json()) as { doc: CustomerProfile | null }
          if (json.doc) {
            setCustomerProfile(json.doc)
          }
        }
      } catch {
        setCustomerProfile(null)
      }
    }

    void fetchProfile()
  }, [user])

  useEffect(() => {
    return () => {
      setShippingAddress(undefined)
      setBillingAddress(undefined)
      setBillingAddressSameAsShipping(true)
      setTaxQuote(null)
    }
  }, [])

  const loadTaxQuote = useCallback(async () => {
    if (!cart || !billingAddress || !effectiveShippingAddress) {
      return
    }

    try {
      const response = await fetch('/api/tax/quote', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          shippingCountry: effectiveShippingAddress.country,
          customerCountry: billingAddress.country,
          customerProfileId: customerProfile?.id,
          customerType: effectiveCustomerType,
          ...(typeof (cart as { subtotalNet?: number }).subtotalNet === 'number' &&
          typeof (cart as { subtotalGross?: number }).subtotalGross === 'number'
            ? {
                subtotalNet: (cart as { subtotalNet: number }).subtotalNet,
                subtotalGross: (cart as { subtotalGross: number }).subtotalGross,
              }
            : { subtotalGross: cart.subtotal || 0 }),
        }),
      })

      if (!response.ok) {
        throw new Error('Unable to compute tax quote')
      }

      const quote = (await response.json()) as TaxQuote
      setTaxQuote(quote)
    } catch (error) {
      setTaxQuote(null)
      setError(error instanceof Error ? error.message : 'Unable to compute tax quote')
    }
  }, [cart, billingAddress, effectiveShippingAddress, customerProfile?.id, effectiveCustomerType])

  useEffect(() => {
    void loadTaxQuote()
  }, [loadTaxQuote])

  const validateShippingAddress = useCallback(async (): Promise<boolean> => {
    if (!effectiveShippingAddress) {
      setError('Please provide a shipping address.')
      return false
    }

    const response = await fetch('/api/address/validate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        address: {
          addressLine1: effectiveShippingAddress.addressLine1,
          addressLine2: effectiveShippingAddress.addressLine2,
          city: effectiveShippingAddress.city,
          state: effectiveShippingAddress.state,
          postalCode: effectiveShippingAddress.postalCode,
          country: effectiveShippingAddress.country,
        },
      }),
    })

    if (!response.ok) {
      setError('Unable to validate shipping address.')
      return false
    }

    const result = (await response.json()) as { isDeliverable?: boolean }

    if (!result.isDeliverable) {
      setError('Shipping address is not valid/deliverable. Please review it before checkout.')
      return false
    }

    return true
  }, [effectiveShippingAddress])

  const initiateStripePayment = useCallback(async () => {
    if (!user || !billingAddress || !effectiveShippingAddress) {
      setError('Please complete billing/shipping details first.')
      return
    }

    setError(null)

    const isAddressValid = await validateShippingAddress()
    if (!isAddressValid) {
      return
    }

    try {
      const data = (await initiatePayment('stripe', {
        additionalData: {
          customerEmail: user.email,
          billingAddress,
          shippingAddress: effectiveShippingAddress,
        },
      })) as Record<string, unknown>

      if (data) {
        setPaymentData(data)
      }
    } catch (error) {
      const errorData = error instanceof Error ? JSON.parse(error.message) : {}
      let errorMessage = 'An error occurred while initiating payment.'

      if (errorData?.cause?.code === 'OutOfStock') {
        errorMessage = 'One or more items in your cart are out of stock.'
      }

      setError(errorMessage)
      toast.error(errorMessage)
    }
  }, [billingAddress, effectiveShippingAddress, initiatePayment, user, validateShippingAddress])

  const placeBankTransferOrder = useCallback(async () => {
    if (!user || !billingAddress || !effectiveShippingAddress) {
      setError('Please complete billing/shipping details first.')
      return
    }

    setError(null)
    setProcessingPayment(true)

    const isAddressValid = await validateShippingAddress()
    if (!isAddressValid) {
      setProcessingPayment(false)
      return
    }

    try {
      const initiation = (await initiatePayment('bank_transfer', {
        additionalData: {
          customerEmail: user.email,
          billingAddress,
          shippingAddress: effectiveShippingAddress,
        },
      })) as { transactionID?: number }

      if (!initiation?.transactionID) {
        throw new Error('Missing transactionID for bank transfer order confirmation')
      }

      const confirmation = (await confirmOrder('bank_transfer', {
        additionalData: {
          transactionID: initiation.transactionID,
          customerEmail: user.email,
        },
      })) as { orderID?: number }

      if (!confirmation?.orderID) {
        throw new Error('Bank transfer order confirmation failed')
      }

      clearCart()
      router.push(`/orders/${confirmation.orderID}`)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to create bank transfer order')
    } finally {
      setProcessingPayment(false)
    }
  }, [billingAddress, confirmOrder, effectiveShippingAddress, initiatePayment, router, user, validateShippingAddress, clearCart])

  if (!stripe) return null

  if (cartIsEmpty && isProcessingPayment) {
    return (
      <div className="py-12 w-full items-center justify-center">
        <div className="prose dark:prose-invert text-center max-w-none self-center mb-8">
          <p>Processing your order...</p>
        </div>
        <LoadingSpinner />
      </div>
    )
  }

  if (cartIsEmpty) {
    return (
      <div className="prose dark:prose-invert py-12 w-full items-center">
        <p>Your cart is empty.</p>
        <Link href="/search">Continue shopping?</Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-stretch justify-stretch my-8 md:flex-row grow gap-10 md:gap-6 lg:gap-8">
      <div className="basis-full lg:basis-2/3 flex flex-col gap-8 justify-stretch">
        <h2 className="font-medium text-3xl">Contact</h2>

        <div className="bg-accent dark:bg-card rounded-lg p-4 ">
          <p>{user?.email}</p>
          <p>
            Need another account?{' '}
            <Link className="underline" href="/logout">
              Log out
            </Link>
          </p>
        </div>

        <h2 className="font-medium text-3xl">Address</h2>

        {billingAddress ? (
          <div className="flex flex-col gap-2">
            <AddressItem
              actions={
                <div className="flex flex-col gap-2">
                  <Button
                    variant={'outline'}
                    disabled={Boolean(paymentData)}
                    onClick={(e) => {
                      e.preventDefault()
                      setBillingAddress(undefined)
                    }}
                  >
                    Remove
                  </Button>
                  <CheckoutAddresses
                    setAddress={setBillingAddress}
                    compact
                    triggerText="Change address"
                    disabled={Boolean(paymentData)}
                  />
                  <CreateAddressModal
                    buttonText="Add new address"
                    disabled={Boolean(paymentData)}
                    callback={(address) => {
                      setBillingAddress(address)
                    }}
                  />
                </div>
              }
              address={billingAddress}
            />
          </div>
        ) : (
          <>
            <CheckoutAddresses heading="Billing address" setAddress={setBillingAddress} />
            <CreateAddressModal
              callback={(address) => {
                setBillingAddress(address)
              }}
            />
          </>
        )}

        <div className="flex gap-4 items-center">
          <Checkbox
            id="shippingTheSameAsBilling"
            checked={billingAddressSameAsShipping}
            disabled={Boolean(paymentData)}
            onCheckedChange={(state) => {
              setBillingAddressSameAsShipping(state as boolean)
            }}
          />
          <label htmlFor="shippingTheSameAsBilling">Shipping is the same as billing</label>
        </div>

        {!billingAddressSameAsShipping && (
          <>
            {shippingAddress ? (
              <div className="flex flex-col gap-2">
                <AddressItem
                  actions={
                    <div className="flex flex-col gap-2">
                      <Button
                        variant={'outline'}
                        disabled={Boolean(paymentData)}
                        onClick={(e) => {
                          e.preventDefault()
                          setShippingAddress(undefined)
                        }}
                      >
                        Remove
                      </Button>
                      <CheckoutAddresses
                        setAddress={setShippingAddress}
                        compact
                        triggerText="Change shipping address"
                        disabled={Boolean(paymentData)}
                      />
                      <CreateAddressModal
                        buttonText="Add new address"
                        disabled={Boolean(paymentData)}
                        callback={(address) => {
                          setShippingAddress(address)
                        }}
                      />
                    </div>
                  }
                  address={shippingAddress}
                />
              </div>
            ) : (
              <>
                <CheckoutAddresses
                  heading="Shipping address"
                  description="Please select a shipping address."
                  setAddress={setShippingAddress}
                />
                <CreateAddressModal
                  callback={(address) => {
                    setShippingAddress(address)
                  }}
                />
              </>
            )}
          </>
        )}

        {!paymentData && (
          <>
            <div className="flex flex-col gap-4">
              <h2 className="font-medium text-xl">Tipo acquirente</h2>
              <div className="flex gap-6">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="checkoutB2C"
                    checked={effectiveCustomerType === 'B2C'}
                    disabled={Boolean(paymentData)}
                    onCheckedChange={(checked) => {
                      if (checked) setCheckoutCustomerType('B2C')
                    }}
                  />
                  <label htmlFor="checkoutB2C">Privato (B2C)</label>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="checkoutB2B"
                    checked={effectiveCustomerType === 'B2B'}
                    disabled={Boolean(paymentData)}
                    onCheckedChange={(checked) => {
                      if (checked) setCheckoutCustomerType('B2B')
                    }}
                  />
                  <label htmlFor="checkoutB2B">Azienda (B2B)</label>
                </div>
              </div>
              {taxQuote?.isB2BBlocked && (
                <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-4">
                  <p className="font-medium">
                    Per acquisti B2B con indirizzo UE è necessaria una P.IVA valida.
                  </p>
                  <p className="text-sm mt-1">
                    Verifica la P.IVA nella sezione Profilo fiscale del tuo{' '}
                    <Link href="/account" className="underline">
                      account
                    </Link>
                    .
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-4">
            <Button
              className="self-start"
              disabled={!canGoToPayment || isProcessingPayment}
              onClick={(e) => {
                e.preventDefault()
                void initiateStripePayment()
              }}
            >
              Go to card payment
            </Button>

            <Button
              className="self-start"
              variant="outline"
              disabled={!canGoToPayment || isProcessingPayment}
              onClick={(e) => {
                e.preventDefault()
                void placeBankTransferOrder()
              }}
            >
              Place order with bank transfer
            </Button>
          </div>
          </>
        )}

        {!paymentData?.['clientSecret'] && error && (
          <div className="my-8">
            <Message error={error} />

            <Button
              onClick={(e) => {
                e.preventDefault()
                router.refresh()
              }}
              variant="default"
            >
              Try again
            </Button>
          </div>
        )}

        <Suspense fallback={<React.Fragment />}>
          {Boolean(stripeClientSecret) && (
            <div className="pb-16">
              <h2 className="font-medium text-3xl">Payment</h2>
              {error && <p>{`Error: ${error}`}</p>}
              <Elements
                key={stripeClientSecret}
                options={stripeElementsOptions ?? undefined}
                stripe={stripe}
              >
                <div className="flex flex-col gap-8">
                  <CheckoutForm
                    customerEmail={user?.email}
                    billingAddress={billingAddress}
                    shippingAddress={effectiveShippingAddress}
                    setProcessingPayment={setProcessingPayment}
                  />
                  <Button
                    variant="ghost"
                    className="self-start"
                    onClick={() => setPaymentData(null)}
                  >
                    Cancel payment
                  </Button>
                </div>
              </Elements>
            </div>
          )}
        </Suspense>
      </div>

      {!cartIsEmpty && (
        <div className="basis-full lg:basis-1/3 lg:pl-8 p-8 border-none bg-primary/5 flex flex-col gap-8 rounded-lg">
          <h2 className="text-3xl font-medium">Your cart</h2>
          {cart?.items?.map((item, index) => {
            if (typeof item.product === 'object' && item.product) {
              const {
                product,
                product: { meta, title, gallery },
                quantity,
                variant,
              } = item

              if (!quantity) return null

              let image = gallery?.[0]?.image || meta?.image
              let price = product?.priceInEUR || product?.priceInUSD

              const isVariant = Boolean(variant) && typeof variant === 'object'

              if (isVariant) {
                price = variant?.priceInEUR || variant?.priceInUSD

                const imageVariant = product.gallery?.find((entry: any) => {
                  if (!entry.variantOption) return false
                  const variantOptionID =
                    typeof entry.variantOption === 'object' ? entry.variantOption.id : entry.variantOption

                  const hasMatch = variant?.options?.some((option: any) => {
                    if (typeof option === 'object') return option.id === variantOptionID
                    return option === variantOptionID
                  })

                  return hasMatch
                })

                if (imageVariant && typeof imageVariant.image !== 'string') {
                  image = imageVariant.image
                }
              }

              return (
                <div className="flex items-start gap-4" key={index}>
                  <div className="flex items-stretch justify-stretch h-20 w-20 p-2 rounded-lg border">
                    <div className="relative w-full h-full">
                      {image && typeof image !== 'string' && (
                        <Media className="" fill imgClassName="rounded-lg" resource={image} />
                      )}
                    </div>
                  </div>
                  <div className="flex grow justify-between items-center">
                    <div className="flex flex-col gap-1">
                      <p className="font-medium text-lg">{title}</p>
                      {variant && typeof variant === 'object' && (
                        <p className="text-sm font-mono text-primary/50 tracking-widest">
                          {variant.options
                            ?.map((option: any) => {
                              if (typeof option === 'object') return option.label
                              return null
                            })
                            .join(', ')}
                        </p>
                      )}
                      <div>
                        {'x'}
                        {quantity}
                      </div>
                    </div>

                    {typeof price === 'number' && <Price amount={price} />}
                  </div>
                </div>
              )
            }
            return null
          })}

          <hr />

          <div className="flex justify-between items-center gap-2">
            <span className="uppercase">Tax amount</span>{' '}
            <Price amount={taxQuote?.taxAmount || 0} />
          </div>

          <div className="flex justify-between items-center gap-2">
            <span className="uppercase">Total</span>{' '}
            <Price className="text-3xl font-medium" amount={taxQuote?.total || cart.subtotal || 0} />
          </div>

          {taxQuote?.reasonCode && (
            <p className="text-xs uppercase tracking-wide text-primary/50">Tax rule: {taxQuote.reasonCode}</p>
          )}
        </div>
      )}
    </div>
  )
}
