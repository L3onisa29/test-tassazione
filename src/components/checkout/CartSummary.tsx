'use client'

import { Media } from '@/components/Media'
import { Price } from '@/components/Price'
import { TaxQuote, estimateNetFromGross } from '@/components/checkout/utils/pricing'
import React from 'react'

type CartLike = {
  items?: any[]
  subtotal?: number | null
}

type Props = {
  cart?: CartLike | null
  taxQuote: TaxQuote | null
}

export const CartSummary: React.FC<Props> = ({ cart, taxQuote }) => {
  const isNoVatPricing = Boolean(
    taxQuote && taxQuote.taxBehavior === 'exclusive' && Number(taxQuote.taxRate || 0) === 0,
  )
  const vatDiscountSubtotal = taxQuote ? Math.max(0, taxQuote.subtotalGross - taxQuote.subtotalNet) : 0

  return (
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

                {typeof price === 'number' && (
                  <div className="flex flex-col items-end">
                    {isNoVatPricing ? (
                      <>
                        <span className="text-xs uppercase text-primary/60">List price (VAT incl.)</span>
                        <Price amount={price} className="text-sm text-primary/70 line-through" />
                        <span className="text-xs uppercase text-primary/60 mt-1">Charged (no VAT)</span>
                        <Price amount={estimateNetFromGross(price, taxQuote)} />
                      </>
                    ) : (
                      <Price amount={price} />
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        }
        return null
      })}

      <hr />

      {taxQuote ? (
        <div className="flex flex-col gap-3">
          {isNoVatPricing ? (
            <>
              <div className="flex justify-between items-center gap-2">
                <span className="uppercase text-sm text-primary/70">Subtotal (list, VAT incl.)</span>
                <Price amount={taxQuote.subtotalGross} />
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="uppercase text-sm text-primary/70">
                  VAT discount
                  {taxQuote.isReverseCharge ? ' (Reverse charge)' : ' (Export outside EU)'}
                </span>
                <Price amount={-vatDiscountSubtotal} />
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="uppercase text-sm text-primary/70">Subtotal charged (no VAT)</span>
                <Price amount={taxQuote.subtotalNet} />
              </div>
            </>
          ) : (
            <div className="flex justify-between items-center gap-2">
              <span className="uppercase text-sm text-primary/70">Subtotal (net)</span>
              <Price amount={taxQuote.subtotalNet} />
            </div>
          )}
          <div className="flex justify-between items-center gap-2">
            <span className="uppercase text-sm text-primary/70">
              {taxQuote.isReverseCharge
                ? 'VAT 0% (Reverse charge)'
                : isNoVatPricing
                  ? 'VAT 0% (Export outside EU)'
                  : `VAT (${Number(taxQuote.taxRate || 0).toFixed(2)}%)`}
            </span>
            <Price amount={taxQuote.taxAmount} />
          </div>
          <div className="flex justify-between items-center gap-2">
            <span className="uppercase">Total</span>
            <Price className="text-3xl font-medium" amount={taxQuote.totalAmount} />
          </div>
        </div>
      ) : (
        <div className="flex justify-between items-center gap-2">
          <span className="uppercase">Total</span>{' '}
          <Price className="text-3xl font-medium" amount={cart?.subtotal || 0} />
        </div>
      )}
    </div>
  )
}
