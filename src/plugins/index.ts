import { ecommercePlugin } from '@payloadcms/plugin-ecommerce'
import { formBuilderPlugin } from '@payloadcms/plugin-form-builder'
import { seoPlugin } from '@payloadcms/plugin-seo'
import { GenerateTitle, GenerateURL } from '@payloadcms/plugin-seo/types'
import { FixedToolbarFeature, HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import { Plugin } from 'payload'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { adminOrPublishedStatus } from '@/access/adminOrPublishedStatus'
import { customerOnlyFieldAccess } from '@/access/customerOnlyFieldAccess'
import { isAdmin } from '@/access/isAdmin'
import { isDocumentOwner } from '@/access/isDocumentOwner'
import { cartsCollectionOverride } from '@/collections/Commerce/CartsOverride'
import {
  addressFieldsOverride,
  ordersCollectionOverride,
  transactionsCollectionOverride,
} from '@/collections/Commerce/overrides'
import { variantsCollectionOverride } from '@/collections/Commerce/VariantsOverride'
import { ProductsCollection } from '@/collections/Products'
import { Page, Product } from '@/payload-types'
import { bankTransferAdapter } from '@/payments/bankTransferAdapter'
import { stripeTaxAdapter } from '@/payments/stripeTaxAdapter'
import { getServerSideURL } from '@/utilities/getURL'

const generateTitle: GenerateTitle<Product | Page> = ({ doc }) => {
  return doc?.title ? `${doc.title} | Payload Ecommerce Template` : 'Payload Ecommerce Template'
}

const generateURL: GenerateURL<Product | Page> = ({ doc }) => {
  const url = getServerSideURL()

  return doc?.slug ? `${url}/${doc.slug}` : url
}

export const plugins: Plugin[] = [
  seoPlugin({
    generateTitle,
    generateURL,
  }),
  formBuilderPlugin({
    fields: {
      payment: false,
    },
    formSubmissionOverrides: {
      admin: {
        group: 'Content',
      },
    },
    formOverrides: {
      admin: {
        group: 'Content',
      },
      fields: ({ defaultFields }) => {
        return defaultFields.map((field) => {
          if ('name' in field && field.name === 'confirmationMessage') {
            return {
              ...field,
              editor: lexicalEditor({
                features: ({ rootFeatures }) => {
                  return [
                    ...rootFeatures,
                    FixedToolbarFeature(),
                    HeadingFeature({ enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'] }),
                  ]
                },
              }),
            }
          }
          return field
        })
      },
    },
  }),
  ecommercePlugin({
    access: {
      adminOnlyFieldAccess,
      adminOrPublishedStatus,
      customerOnlyFieldAccess,
      isAdmin,
      isDocumentOwner,
    },
    customers: {
      slug: 'users',
    },
    carts: {
      allowGuestCarts: true,
      cartsCollectionOverride,
    },
    currencies: {
      defaultCurrency: 'EUR',
      supportedCurrencies: [
        {
          code: 'USD',
          decimals: 2,
          label: 'US Dollar',
          symbol: '$',
        },
        {
          code: 'EUR',
          decimals: 2,
          label: 'Euro',
          symbol: '€',
        },
      ],
    },
    addresses: {
      addressFields: addressFieldsOverride,
    },
    orders: {
      ordersCollectionOverride,
    },
    transactions: {
      transactionsCollectionOverride,
    },
    payments: {
      paymentMethods: [
        stripeTaxAdapter({
          secretKey: process.env.STRIPE_SECRET_KEY!,
          webhookSecret:
            process.env.STRIPE_WEBHOOKS_SIGNING_SECRET || process.env.STRIPE_WEBHOOK_SECRET || '',
        }),
        bankTransferAdapter(),
      ],
    },
    products: {
      productsCollectionOverride: ProductsCollection,
      variants: {
        variantsCollectionOverride,
      },
    },
  }),
]
