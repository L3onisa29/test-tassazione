'use client'

import { Media } from '@/components/Media'
import { Message } from '@/components/Message'
import { Price } from '@/components/Price'
import { CheckoutForm } from '@/components/forms/CheckoutForm'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cssVariables } from '@/cssVariables'
import type { Address } from '@/payload-types'
import { useAuth } from '@/providers/Auth'
import { useTheme } from '@/providers/Theme'
import { getClientSideURL } from '@/utilities/getURL'
import { useCart, usePayments } from '@payloadcms/plugin-ecommerce/client/react'
import { Elements } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

const apiKey = `${process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY}`
const stripe = loadStripe(apiKey)

type TaxQuote = {
  total: number
}

type BillingProfileMainOffice = {
  addressLine1?: string | null
  addressLine2?: string | null
  city?: string | null
  state?: string | null
  postalCode?: string | null
  country?: string | null
}

type CustomerProfileDoc = {
  id: number
  legalName?: string | null
  customerType?: 'B2B' | 'B2C' | null
  billingProfile?: {
    legalName?: string | null
    companyOffices?: {
      main?: BillingProfileMainOffice | null
    } | null
  } | null
}

type AddressDoc = Partial<Address> & {
  id: number
  isDefault?: boolean | null
}

type AddressFieldKey =
  | 'firstName'
  | 'lastName'
  | 'company'
  | 'addressLine1'
  | 'addressLine2'
  | 'city'
  | 'state'
  | 'postalCode'
  | 'country'
  | 'phone'

const normalizeCountryCode = (value?: string | null): string => (value || '').trim().toUpperCase()

const toNullableText = (value?: string | null): string | undefined => {
  const normalized = (value || '').trim()
  return normalized || undefined
}

const buildOrganizationAddress = (profile?: CustomerProfileDoc | null): Partial<Address> | undefined => {
  if (!profile) return undefined

  const mainOffice = profile.billingProfile?.companyOffices?.main
  const companyName = toNullableText(profile.billingProfile?.legalName || profile.legalName)
  const addressLine1 = toNullableText(mainOffice?.addressLine1)
  const addressLine2 = toNullableText(mainOffice?.addressLine2)
  const city = toNullableText(mainOffice?.city)
  const state = toNullableText(mainOffice?.state)
  const postalCode = toNullableText(mainOffice?.postalCode)
  const country = normalizeCountryCode(mainOffice?.country)

  if (!mainOffice && !companyName) return undefined

  return {
    firstName: companyName,
    addressLine1,
    addressLine2,
    city,
    state,
    postalCode,
    country: (country || undefined) as Address['country'] | undefined,
  }
}

const getAddressFromDoc = (doc?: Partial<Address> | null): Partial<Address> => {
  if (!doc) return {}

  return {
    title: doc.title,
    firstName: doc.firstName,
    lastName: doc.lastName,
    company: doc.company,
    addressLine1: doc.addressLine1,
    addressLine2: doc.addressLine2,
    city: doc.city,
    state: doc.state,
    postalCode: doc.postalCode,
    country: (normalizeCountryCode(doc.country) || undefined) as Address['country'] | undefined,
    phone: doc.phone,
  }
}

const sanitizeAddressForCheckout = (address: Partial<Address>): Partial<Address> => {
  return {
    ...address,
    country: (normalizeCountryCode(address.country) || undefined) as Address['country'] | undefined,
  }
}

const isAddressComplete = (address?: Partial<Address>): boolean => {
  if (!address) return false

  return Boolean(
    toNullableText(address.addressLine1) &&
      toNullableText(address.city) &&
      toNullableText(address.postalCode) &&
      normalizeCountryCode(address.country),
  )
}

const isValidEmail = (email: string): boolean => /.+@.+\..+/.test((email || '').trim())

const parsePaymentError = (error: Error): { cause?: { code?: string } } | null => {
  try {
    return JSON.parse(error.message) as { cause?: { code?: string } }
  } catch {
    return null
  }
}

type AddressFieldsProps = {
  address: Partial<Address>
  disabled?: boolean
  heading: string
  onChange: (field: AddressFieldKey, value: string) => void
}

const AddressFields: React.FC<AddressFieldsProps> = ({ address, disabled = false, heading, onChange }) => {
  return (
    <div className="rounded-lg border p-4">
      <h3 className="font-medium text-lg mb-4">{heading}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor={`${heading}-firstName`}>First name</Label>
          <Input
            id={`${heading}-firstName`}
            disabled={disabled}
            value={address.firstName || ''}
            onChange={(event) => onChange('firstName', event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${heading}-lastName`}>Last name</Label>
          <Input
            id={`${heading}-lastName`}
            disabled={disabled}
            value={address.lastName || ''}
            onChange={(event) => onChange('lastName', event.target.value)}
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor={`${heading}-company`}>Company</Label>
          <Input
            id={`${heading}-company`}
            disabled={disabled}
            value={address.company || ''}
            onChange={(event) => onChange('company', event.target.value)}
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor={`${heading}-addressLine1`}>Address line 1 *</Label>
          <Input
            id={`${heading}-addressLine1`}
            disabled={disabled}
            value={address.addressLine1 || ''}
            onChange={(event) => onChange('addressLine1', event.target.value)}
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor={`${heading}-addressLine2`}>Address line 2</Label>
          <Input
            id={`${heading}-addressLine2`}
            disabled={disabled}
            value={address.addressLine2 || ''}
            onChange={(event) => onChange('addressLine2', event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${heading}-city`}>City *</Label>
          <Input
            id={`${heading}-city`}
            disabled={disabled}
            value={address.city || ''}
            onChange={(event) => onChange('city', event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${heading}-state`}>State</Label>
          <Input
            id={`${heading}-state`}
            disabled={disabled}
            value={address.state || ''}
            onChange={(event) => onChange('state', event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${heading}-postalCode`}>Postal code *</Label>
          <Input
            id={`${heading}-postalCode`}
            disabled={disabled}
            value={address.postalCode || ''}
            onChange={(event) => onChange('postalCode', event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${heading}-country`}>Country (ISO-2) *</Label>
          <Input
            id={`${heading}-country`}
            disabled={disabled}
            value={address.country || ''}
            onChange={(event) => onChange('country', normalizeCountryCode(event.target.value))}
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor={`${heading}-phone`}>Phone</Label>
          <Input
            id={`${heading}-phone`}
            disabled={disabled}
            value={address.phone || ''}
            onChange={(event) => onChange('phone', event.target.value)}
          />
        </div>
      </div>
    </div>
  )
}

export const CheckoutPage: React.FC = () => {
  const { user } = useAuth()
  const router = useRouter()
  const { cart, clearCart } = useCart()
  const { theme } = useTheme()
  const { initiatePayment, confirmOrder } = usePayments()

  const [customerEmail, setCustomerEmail] = useState('')
  const [billingAddress, setBillingAddress] = useState<Partial<Address>>({})
  const [shippingAddress, setShippingAddress] = useState<Partial<Address>>({})
  const [shippingAddressSameAsBilling, setShippingAddressSameAsBilling] = useState(true)
  const [paymentData, setPaymentData] = useState<null | Record<string, unknown>>(null)
  const [isProcessingPayment, setProcessingPayment] = useState(false)
  const [taxQuote, setTaxQuote] = useState<TaxQuote | null>(null)
  const [error, setError] = useState<null | string>(null)

  const cartIsEmpty = !cart || !cart.items || !cart.items.length

  const effectiveShippingAddress = useMemo(() => {
    return shippingAddressSameAsBilling ? billingAddress : shippingAddress
  }, [shippingAddressSameAsBilling, billingAddress, shippingAddress])

  const canGoToPayment = useMemo(() => {
    return (
      isValidEmail(customerEmail) &&
      isAddressComplete(billingAddress) &&
      isAddressComplete(effectiveShippingAddress)
    )
  }, [customerEmail, billingAddress, effectiveShippingAddress])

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
    setCustomerEmail(user?.email || '')

    if (!user) {
      setBillingAddress({})
      setShippingAddress({})
      setShippingAddressSameAsBilling(true)
      return
    }

    let cancelled = false

    const fetchCustomerPrefill = async () => {
      try {
        const baseURL = getClientSideURL() || process.env.NEXT_PUBLIC_SERVER_URL || ''

        const [profileResponse, addressesResponse] = await Promise.all([
          fetch(`${baseURL}/api/customer-profiles/me`, {
            credentials: 'include',
          }),
          fetch(`${baseURL}/api/addresses?depth=0&limit=50`, {
            credentials: 'include',
          }),
        ])

        if (cancelled) return

        if (profileResponse.ok) {
          const profileJson = (await profileResponse.json()) as { doc: CustomerProfileDoc | null }
          const profileAddress = buildOrganizationAddress(profileJson.doc)
          if (profileAddress) {
            setBillingAddress(profileAddress)
          }
        }

        if (addressesResponse.ok) {
          const addressesJson = (await addressesResponse.json()) as { docs?: AddressDoc[] }
          const addresses = Array.isArray(addressesJson.docs) ? addressesJson.docs : []
          const defaultAddress = addresses.find((address) => address?.isDefault) || addresses[0]

          if (defaultAddress) {
            setShippingAddress(getAddressFromDoc(defaultAddress))
          }
        }
      } catch {
        if (!cancelled) {
          setBillingAddress((prev) => prev)
        }
      }
    }

    void fetchCustomerPrefill()

    return () => {
      cancelled = true
    }
  }, [user])

  const updateBillingField = useCallback((field: AddressFieldKey, value: string) => {
    setBillingAddress((current) => ({
      ...current,
      [field]: value,
    }))
  }, [])

  const updateShippingField = useCallback((field: AddressFieldKey, value: string) => {
    setShippingAddress((current) => ({
      ...current,
      [field]: value,
    }))
  }, [])

  const loadTaxQuote = useCallback(async () => {
    if (!cart || !isAddressComplete(billingAddress) || !isAddressComplete(effectiveShippingAddress)) {
      setTaxQuote(null)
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
        throw new Error('Unable to compute quote')
      }

      const quote = (await response.json()) as TaxQuote
      setTaxQuote(quote)
    } catch {
      setTaxQuote(null)
    }
  }, [cart, billingAddress, effectiveShippingAddress])

  useEffect(() => {
    void loadTaxQuote()
  }, [loadTaxQuote])

  const validateShippingAddress = useCallback(async (): Promise<boolean> => {
    if (!isAddressComplete(effectiveShippingAddress)) {
      setError('Please provide a valid shipping address.')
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
    if (!canGoToPayment) {
      setError('Please complete contact and address details first.')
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
          customerEmail,
          billingAddress: sanitizeAddressForCheckout(billingAddress),
          shippingAddress: sanitizeAddressForCheckout(effectiveShippingAddress),
        },
      })) as Record<string, unknown>

      if (data) {
        setPaymentData(data)
      }
    } catch (paymentError) {
      const errorData = paymentError instanceof Error ? parsePaymentError(paymentError) : null
      let errorMessage = 'An error occurred while initiating payment.'

      if (errorData?.cause?.code === 'OutOfStock') {
        errorMessage = 'One or more items in your cart are out of stock.'
      }

      setError(errorMessage)
      toast.error(errorMessage)
    }
  }, [billingAddress, canGoToPayment, customerEmail, effectiveShippingAddress, initiatePayment, validateShippingAddress])

  const placeBankTransferOrder = useCallback(async () => {
    if (!canGoToPayment) {
      setError('Please complete contact and address details first.')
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
          customerEmail,
          billingAddress: sanitizeAddressForCheckout(billingAddress),
          shippingAddress: sanitizeAddressForCheckout(effectiveShippingAddress),
        },
      })) as { transactionID?: number }

      if (!initiation?.transactionID) {
        throw new Error('Missing transactionID for bank transfer order confirmation')
      }

      const confirmation = (await confirmOrder('bank_transfer', {
        additionalData: {
          transactionID: initiation.transactionID,
          customerEmail,
        },
      })) as { orderID?: number }

      if (!confirmation?.orderID) {
        throw new Error('Bank transfer order confirmation failed')
      }

      clearCart()

      const guestQuery = !user && customerEmail ? `?email=${encodeURIComponent(customerEmail)}` : ''
      router.push(`/orders/${confirmation.orderID}${guestQuery}`)
    } catch (bankTransferError) {
      setError(bankTransferError instanceof Error ? bankTransferError.message : 'Unable to create bank transfer order')
    } finally {
      setProcessingPayment(false)
    }
  }, [billingAddress, canGoToPayment, confirmOrder, customerEmail, effectiveShippingAddress, initiatePayment, router, user, validateShippingAddress, clearCart])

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

        <div className="rounded-lg border p-4 space-y-3">
          <div className="space-y-2">
            <Label htmlFor="checkout-email">Email *</Label>
            <Input
              id="checkout-email"
              type="email"
              value={customerEmail}
              disabled={Boolean(paymentData)}
              onChange={(event) => setCustomerEmail(event.target.value)}
              placeholder="name@example.com"
            />
          </div>

          {user ? (
            <p className="text-sm text-muted-foreground">
              Logged in as <span className="font-medium">{user.email}</span>.{' '}
              <Link href="/logout" className="underline">
                Log out
              </Link>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Already have an account?{' '}
              <Link href="/login" className="underline">
                Log in
              </Link>
            </p>
          )}
        </div>

        <AddressFields
          heading="Billing address"
          disabled={Boolean(paymentData)}
          address={billingAddress}
          onChange={updateBillingField}
        />

        {user && (
          <p className="text-sm text-muted-foreground -mt-4">
            Billing fields are prefilled from your profile when available.
          </p>
        )}

        <div className="flex gap-4 items-center">
          <Checkbox
            id="shippingDifferent"
            checked={!shippingAddressSameAsBilling}
            disabled={Boolean(paymentData)}
            onCheckedChange={(state) => {
              setShippingAddressSameAsBilling(!Boolean(state))
            }}
          />
          <label htmlFor="shippingDifferent">Use a different shipping address</label>
        </div>

        {!shippingAddressSameAsBilling && (
          <AddressFields
            heading="Shipping address"
            disabled={Boolean(paymentData)}
            address={shippingAddress}
            onChange={updateShippingField}
          />
        )}

        {!paymentData && (
          <div className="flex flex-wrap gap-4">
            <Button
              className="self-start"
              disabled={!canGoToPayment || isProcessingPayment}
              onClick={(event) => {
                event.preventDefault()
                void initiateStripePayment()
              }}
            >
              Go to card payment
            </Button>

            <Button
              className="self-start"
              variant="outline"
              disabled={!canGoToPayment || isProcessingPayment}
              onClick={(event) => {
                event.preventDefault()
                void placeBankTransferOrder()
              }}
            >
              Place order with bank transfer
            </Button>
          </div>
        )}

        {!paymentData?.['clientSecret'] && error && (
          <div className="my-8">
            <Message error={error} />

            <Button
              onClick={(event) => {
                event.preventDefault()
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
                    customerEmail={customerEmail}
                    billingAddress={sanitizeAddressForCheckout(billingAddress)}
                    shippingAddress={sanitizeAddressForCheckout(effectiveShippingAddress)}
                    setProcessingPayment={setProcessingPayment}
                  />
                  <Button variant="ghost" className="self-start" onClick={() => setPaymentData(null)}>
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
            <span className="uppercase">Total</span>{' '}
            <Price className="text-3xl font-medium" amount={taxQuote?.total || cart.subtotal || 0} />
          </div>
        </div>
      )}
    </div>
  )
}
