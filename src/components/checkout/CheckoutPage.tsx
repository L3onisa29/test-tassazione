'use client'

import { Message } from '@/components/Message'
import { AddressFields } from '@/components/checkout/AddressFields'
import { StripePaymentSection } from '@/components/checkout/StripePaymentSection'
import { CheckoutAddresses } from '@/components/checkout/CheckoutAddresses'
import { CartSummary } from '@/components/checkout/CartSummary'
import {
  AddressDoc,
  AddressFieldKey,
  CustomerProfileDoc,
  buildOrganizationAddress,
  getAddressFromDoc,
  isAddressComplete,
  isValidEmail,
  sanitizeAddressForCheckout,
} from '@/components/checkout/utils/address'
import {
  CartTaxFingerprintItem,
  buildCartTaxFingerprint,
  buildTaxAddressFingerprint,
  getVariantID,
} from '@/components/checkout/utils/fingerprints'
import { TaxQuote } from '@/components/checkout/utils/pricing'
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
import { loadStripe } from '@stripe/stripe-js'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AddressItem } from '@/components/addresses/AddressItem'

const apiKey = `${process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY}`
const stripe = loadStripe(apiKey)

const parsePaymentError = (error: Error): { cause?: { code?: string } } | null => {
  try {
    return JSON.parse(error.message) as { cause?: { code?: string } }
  } catch {
    return null
  }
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
  const [showShippingAddressSelector, setShowShippingAddressSelector] = useState(false)
  const [checkoutStep, setCheckoutStep] = useState<'details' | 'payment'>('details')
  const [stripeFormClientSecret, setStripeFormClientSecret] = useState('')
  const [stripeFormPaymentIntentID, setStripeFormPaymentIntentID] = useState('')
  const [isProcessingPayment, setProcessingPayment] = useState(false)
  const [taxQuote, setTaxQuote] = useState<TaxQuote | null>(null)
  const [error, setError] = useState<null | string>(null)
  const lastTaxFingerprintRef = useRef<string>('')
  const didPrefillRef = useRef(false)
  const prefilledUserIDRef = useRef<number | string | null>(null)
  const hasUserEditedAddressesRef = useRef(false)
  const paymentSessionFingerprintRef = useRef<string>('')
  const taxAbortRef = useRef<AbortController | null>(null)
  const taxRequestCountRef = useRef(0)
  const initiatePaymentRef = useRef(initiatePayment)
  const checkoutDebug = process.env.NEXT_PUBLIC_CHECKOUT_DEBUG === 'true'

  const cartIsEmpty = !cart || !cart.items || !cart.items.length
  const hasActiveStripeSession = Boolean(stripeFormClientSecret && stripeFormPaymentIntentID)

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

  const activePaymentIntentID = stripeFormPaymentIntentID

  const stripeAppearance = useMemo(
    () => ({
      theme: 'stripe' as const,
      variables: {
        borderRadius: '6px',
        colorPrimary: '#858585',
        gridColumnSpacing: '20px',
        gridRowSpacing: '20px',
        colorBackground: theme === 'dark' ? '#0a0a0a' : cssVariables.colors.base0,
        colorDanger: cssVariables.colors.error500,
        colorDangerText: cssVariables.colors.error500,
        colorIcon: theme === 'dark' ? cssVariables.colors.base0 : cssVariables.colors.base1000,
        colorText: theme === 'dark' ? '#858585' : cssVariables.colors.base1000,
        colorTextPlaceholder: '#858585',
        fontFamily: 'Geist, sans-serif',
        fontSizeBase: '16px',
        fontWeightBold: '600',
        fontWeightNormal: '500',
        spacingUnit: '4px',
      },
    }),
    [theme],
  )

  const stripeElementsOptions = useMemo(
    () =>
      stripeFormClientSecret
        ? {
            appearance: stripeAppearance,
            clientSecret: stripeFormClientSecret,
          }
        : null,
    [stripeAppearance, stripeFormClientSecret],
  )

  const debugLog = useCallback(
    (message: string, details?: Record<string, unknown>) => {
      if (!checkoutDebug) return
      console.info(`[checkout] ${message}`, details || {})
    },
    [checkoutDebug],
  )

  useEffect(() => {
    initiatePaymentRef.current = initiatePayment
  }, [initiatePayment])

  useEffect(() => {
    debugLog('stripe session state changed', {
      hasActiveStripeSession,
      paymentIntentID: stripeFormPaymentIntentID || null,
      hasClientSecret: Boolean(stripeFormClientSecret),
    })
  }, [debugLog, hasActiveStripeSession, stripeFormClientSecret, stripeFormPaymentIntentID])

  const billingTaxAddressFingerprint = useMemo(
    () => buildTaxAddressFingerprint(billingAddress),
    [billingAddress],
  )

  const shippingTaxAddressFingerprint = useMemo(
    () => buildTaxAddressFingerprint(effectiveShippingAddress),
    [effectiveShippingAddress],
  )

  useEffect(() => {
    setCustomerEmail(user?.email || '')

    if (!user) {
      didPrefillRef.current = false
      prefilledUserIDRef.current = null
      hasUserEditedAddressesRef.current = false
      setBillingAddress({})
      setShippingAddress({})
      setShippingAddressSameAsBilling(true)
      setShowShippingAddressSelector(false)
      return
    }

    if (prefilledUserIDRef.current !== user.id) {
      didPrefillRef.current = false
      prefilledUserIDRef.current = user.id
    }

    if (didPrefillRef.current || hasUserEditedAddressesRef.current) return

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
          if (profileAddress && !hasUserEditedAddressesRef.current) {
            setBillingAddress(profileAddress)
          }
        }

        if (addressesResponse.ok) {
          const addressesJson = (await addressesResponse.json()) as { docs?: AddressDoc[] }
          const addresses = Array.isArray(addressesJson.docs) ? addressesJson.docs : []
          const defaultAddress = addresses.find((address) => address?.isDefault) || addresses[0]

          if (defaultAddress && !hasUserEditedAddressesRef.current) {
            setShippingAddress(getAddressFromDoc(defaultAddress))
          }
        }

        if (!cancelled) {
          didPrefillRef.current = true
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
    hasUserEditedAddressesRef.current = true
    setBillingAddress((current) => ({
      ...current,
      [field]: value,
    }))
  }, [])

  const updateShippingField = useCallback((field: AddressFieldKey, value: string) => {
    hasUserEditedAddressesRef.current = true
    setShippingAddress((current) => ({
      ...current,
      [field]: value,
    }))
  }, [])

  const selectShippingAddress = useCallback((address: Partial<Address>) => {
    hasUserEditedAddressesRef.current = true

    const selected = getAddressFromDoc(address)
    setShippingAddress(selected)
    setShippingAddressSameAsBilling(false)
    setShowShippingAddressSelector(false)

    setBillingAddress((current) => {
      if (isAddressComplete(current)) return current
      return selected
    })
  }, [])

  const cartTaxFingerprint = useMemo(
    () =>
      buildCartTaxFingerprint(
        cart?.items as CartTaxFingerprintItem[] | undefined,
        cart?.currency || undefined,
      ),
    [cart?.currency, cart?.items],
  )

  const taxRelevantFingerprint = useMemo(() => {
    return JSON.stringify({
      cart: cartTaxFingerprint,
      customerEmail: customerEmail.trim().toLowerCase(),
      billingAddress: billingTaxAddressFingerprint,
      shippingAddress: shippingTaxAddressFingerprint,
    })
  }, [billingTaxAddressFingerprint, cartTaxFingerprint, customerEmail, shippingTaxAddressFingerprint])

  const taxQuoteFingerprint = useMemo(() => {
    if (!cartTaxFingerprint || !isAddressComplete(billingAddress) || !isAddressComplete(effectiveShippingAddress)) {
      return ''
    }

    return JSON.stringify({
      billingAddress: billingTaxAddressFingerprint,
      cart: cartTaxFingerprint,
      shippingAddress: shippingTaxAddressFingerprint,
    })
  }, [
    billingTaxAddressFingerprint,
    cartTaxFingerprint,
    shippingTaxAddressFingerprint,
    billingAddress,
    effectiveShippingAddress,
  ])

  const loadTaxQuote = useCallback(async () => {
    if (!taxQuoteFingerprint || !cart) {
      setTaxQuote(null)
      return
    }

    taxAbortRef.current?.abort()
    const controller = new AbortController()
    taxAbortRef.current = controller
    taxRequestCountRef.current += 1
    debugLog('tax quote request start', {
      requestNumber: taxRequestCountRef.current,
      taxQuoteFingerprint,
    })

    try {
      const response = await fetch('/api/tax/quote', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          shippingAddress: {
            line1: effectiveShippingAddress.addressLine1,
            line2: effectiveShippingAddress.addressLine2,
            city: effectiveShippingAddress.city,
            state: effectiveShippingAddress.state,
            postal_code: effectiveShippingAddress.postalCode,
            country: effectiveShippingAddress.country,
          },
          billingAddress: {
            line1: billingAddress.addressLine1,
            line2: billingAddress.addressLine2,
            city: billingAddress.city,
            state: billingAddress.state,
            postal_code: billingAddress.postalCode,
            country: billingAddress.country,
          },
          shippingCountry: effectiveShippingAddress.country,
          customerCountry: billingAddress.country,
          currency: cart.currency || 'EUR',
          items: cart.items?.map((item) => ({
            id: item.id,
            productID:
              typeof item.product === 'object' && item.product
                ? item.product.id
                : item.product,
            variantID: getVariantID(item.variant),
            quantity: item.quantity,
          })),
          shippingCostCents: 0,
        }),
      })

      if (!response.ok) {
        throw new Error('Unable to compute quote')
      }

      const quote = (await response.json()) as TaxQuote
      setTaxQuote(quote)
      debugLog('tax quote request success', {
        requestNumber: taxRequestCountRef.current,
      })
    } catch {
      if (controller.signal.aborted) {
        debugLog('tax quote request aborted', {
          requestNumber: taxRequestCountRef.current,
        })
        return
      }
      setTaxQuote(null)
      debugLog('tax quote request failed', {
        requestNumber: taxRequestCountRef.current,
      })
    } finally {
      if (taxAbortRef.current === controller) {
        taxAbortRef.current = null
      }
    }
  }, [billingAddress, cart, debugLog, effectiveShippingAddress, taxQuoteFingerprint])

  useEffect(() => {
    if (!taxQuoteFingerprint) {
      lastTaxFingerprintRef.current = ''
      return
    }

    if (lastTaxFingerprintRef.current === taxQuoteFingerprint) return

    const timeoutID = setTimeout(() => {
      lastTaxFingerprintRef.current = taxQuoteFingerprint
      void loadTaxQuote()
    }, 300)

    return () => clearTimeout(timeoutID)
  }, [loadTaxQuote, taxQuoteFingerprint])

  useEffect(() => {
    return () => {
      taxAbortRef.current?.abort()
    }
  }, [])

  const checkoutFormBillingAddress = useMemo(
    () => sanitizeAddressForCheckout(billingAddress),
    [billingAddress],
  )

  useEffect(() => {
    if (!hasActiveStripeSession) return
    if (!taxRelevantFingerprint) return
    if (!paymentSessionFingerprintRef.current) return
    if (paymentSessionFingerprintRef.current === taxRelevantFingerprint) return

    debugLog('payment session invalidated due to tax-relevant changes', {
      previousFingerprint: paymentSessionFingerprintRef.current,
      nextFingerprint: taxRelevantFingerprint,
      paymentIntentID: activePaymentIntentID,
    })

    setError(
      'Billing/shipping data changed. We restarted card payment setup to keep totals correct. Please click "Continue to card payment" again.',
    )
    setStripeFormClientSecret('')
    setStripeFormPaymentIntentID('')
    setCheckoutStep('details')
    paymentSessionFingerprintRef.current = ''
  }, [activePaymentIntentID, debugLog, hasActiveStripeSession, taxRelevantFingerprint])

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
        const clientSecret = typeof data.clientSecret === 'string' ? data.clientSecret : ''
        const paymentIntentID = typeof data.paymentIntentID === 'string' ? data.paymentIntentID : ''
        setStripeFormClientSecret(clientSecret)
        setStripeFormPaymentIntentID(paymentIntentID)
        setCheckoutStep('payment')
        paymentSessionFingerprintRef.current = taxRelevantFingerprint
        debugLog('stripe session created', {
          hasClientSecret: Boolean(clientSecret),
          paymentIntentID,
        })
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
  }, [
    billingAddress,
    canGoToPayment,
    customerEmail,
    debugLog,
    effectiveShippingAddress,
    initiatePayment,
    taxRelevantFingerprint,
    validateShippingAddress,
  ])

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
        <Link href="/shop">Continue shopping?</Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-stretch justify-stretch my-8 md:flex-row grow gap-10 md:gap-6 lg:gap-8">
      <div className="basis-full lg:basis-2/3 flex flex-col gap-8 justify-stretch">
        <div className="rounded-lg border p-4 flex items-center justify-between">
          <p className={`text-sm ${checkoutStep === 'details' ? 'font-semibold' : 'text-muted-foreground'}`}>
            Step 1: Billing & shipping
          </p>
          <p className={`text-sm ${checkoutStep === 'payment' ? 'font-semibold' : 'text-muted-foreground'}`}>
            Step 2: Card payment
          </p>
        </div>

        {checkoutStep === 'details' && (
          <>
        <h2 className="font-medium text-3xl">Contact</h2>

        <div className="rounded-lg border p-4 space-y-3">
          <div className="space-y-2">
            <Label htmlFor="checkout-email">Email *</Label>
            <Input
              id="checkout-email"
              type="email"
              value={customerEmail}
              disabled={hasActiveStripeSession}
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
          disabled={hasActiveStripeSession}
          address={billingAddress}
          onChange={updateBillingField}
        />

        {user && (
          <p className="text-sm text-muted-foreground -mt-4">
            Billing fields are prefilled from your account profile when available.
          </p>
        )}

        <div className="flex gap-4 items-center">
          <Checkbox
            id="shippingDifferent"
            checked={!shippingAddressSameAsBilling}
            disabled={hasActiveStripeSession}
            onCheckedChange={(state) => {
              const shouldUseDifferentShipping = Boolean(state)
              hasUserEditedAddressesRef.current = true
              setShippingAddressSameAsBilling(!shouldUseDifferentShipping)
              if (user) {
                setShowShippingAddressSelector(shouldUseDifferentShipping)
              }
            }}
          />
          <label htmlFor="shippingDifferent">Use a different shipping address</label>
        </div>

        {user && !shippingAddressSameAsBilling && (
          <div className="rounded-lg border p-4 space-y-4">
            <h3 className="font-medium text-lg">Shipping address</h3>
            {showShippingAddressSelector ? (
              <>
                <p className="text-sm text-muted-foreground">
                  Select an address from your profile, then continue checkout.
                </p>
                <CheckoutAddresses
                  compact
                  mode="inline"
                  disabled={hasActiveStripeSession}
                  setAddress={selectShippingAddress}
                />
              </>
            ) : (
              <div className="space-y-4">
                <AddressItem address={shippingAddress as Address} hideActions />
                <Button
                  type="button"
                  variant="outline"
                  disabled={hasActiveStripeSession}
                  onClick={(event) => {
                    event.preventDefault()
                    setShowShippingAddressSelector(true)
                  }}
                >
                  Change address
                </Button>
              </div>
            )}
          </div>
        )}

        {!user && !shippingAddressSameAsBilling && (
          <AddressFields
            heading="Shipping address"
            disabled={hasActiveStripeSession}
            address={shippingAddress}
            onChange={updateShippingField}
          />
        )}

        {!hasActiveStripeSession && (
          <div className="flex flex-wrap gap-4">
            <Button
              className="self-start"
              disabled={!canGoToPayment || isProcessingPayment}
              onClick={(event) => {
                event.preventDefault()
                void initiateStripePayment()
              }}
            >
              Continue to card payment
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

          </>
        )}

        {checkoutStep === 'payment' && (
          <div className="rounded-lg border p-4 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Review completed. Proceed with card payment.
            </p>
            <Button
              variant="outline"
              type="button"
              onClick={(event) => {
                event.preventDefault()
                setCheckoutStep('details')
              }}
            >
              Back to details
            </Button>
          </div>
        )}

        {!hasActiveStripeSession && error && (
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

        {checkoutStep === 'payment' && hasActiveStripeSession && stripeElementsOptions && (
          <StripePaymentSection
            checkoutDebug={checkoutDebug}
            clientSecret={stripeFormClientSecret}
            customerEmail={customerEmail}
            billingAddressForStripe={checkoutFormBillingAddress}
            onCancel={() => {
              setStripeFormClientSecret('')
              setStripeFormPaymentIntentID('')
              setCheckoutStep('details')
              paymentSessionFingerprintRef.current = ''
              debugLog('stripe session cancelled')
            }}
            setProcessingPayment={setProcessingPayment}
            stripe={stripe}
            stripeElementsOptions={stripeElementsOptions}
          />
        )}
      </div>

      {!cartIsEmpty && <CartSummary cart={cart as any} taxQuote={taxQuote} />}
    </div>
  )
}
