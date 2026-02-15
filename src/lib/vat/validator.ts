import { stripCountryPrefix, validateVatNumber, type VatValidationResult } from '@/lib/vat/vies'
import type { VatValidationStatus } from '@/lib/tax/engine'
import Stripe from 'stripe'

export type VatProvider = 'stripe' | 'thevatapi' | 'local-fallback'

export type VatValidationEvidence = {
  checkedAt: string
  status: VatValidationStatus
  isValid: boolean
  countryCode: string
  vatNumber: string
  normalizedVat: string
  providerUsed: VatProvider
  providerTraceId?: string
  error?: string
  rawProviderResponse?: unknown
}

const normalizeCountryCode = (countryCode: string): string => countryCode.trim().toUpperCase()

const normalizeVat = (vatNumber: string): string => vatNumber.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()

const toStripeTaxIdType = (countryCode: string): Stripe.CustomerCreateTaxIdParams.Type => {
  if (countryCode === 'IT') return 'eu_vat'
  return 'eu_vat'
}

const mapStripeVerificationStatus = (
  status?: Stripe.TaxId.Verification.Status | null,
): VatValidationStatus | undefined => {
  if (status === 'verified') return 'valid'
  if (status === 'unverified') return 'invalid'
  return undefined
}

const validateViaStripeTaxID = async (args: {
  stripe: Stripe
  countryCode: string
  vatNumber: string
}): Promise<VatValidationEvidence> => {
  const checkedAt = new Date().toISOString()
  const countryCode = normalizeCountryCode(args.countryCode)
  const vatNumber = normalizeVat(args.vatNumber)
  const normalizedVat = `${countryCode}${vatNumber}`

  let customerID = ''

  try {
    const customer = await args.stripe.customers.create({
      name: `vat-check-${normalizedVat}`,
      address: {
        country: countryCode,
      },
      metadata: {
        vat_validation_probe: 'true',
      },
    })

    customerID = customer.id

    const createdTaxID = await args.stripe.customers.createTaxId(customer.id, {
      type: toStripeTaxIdType(countryCode),
      value: normalizedVat,
    })

    const mappedStatus = mapStripeVerificationStatus(createdTaxID.verification?.status)

    if (!mappedStatus) {
      return {
        checkedAt,
        status: 'error',
        isValid: false,
        countryCode,
        vatNumber: stripCountryPrefix(vatNumber, countryCode),
        normalizedVat,
        providerUsed: 'stripe',
        providerTraceId: createdTaxID.id,
        error: `Stripe verification status inconclusive: ${createdTaxID.verification?.status || 'missing'}`,
        rawProviderResponse: createdTaxID,
      }
    }

    return {
      checkedAt,
      status: mappedStatus,
      isValid: mappedStatus === 'valid',
      countryCode,
      vatNumber: stripCountryPrefix(vatNumber, countryCode),
      normalizedVat,
      providerUsed: 'stripe',
      providerTraceId: createdTaxID.id,
      rawProviderResponse: createdTaxID,
    }
  } catch (error) {
    return {
      checkedAt,
      status: 'error',
      isValid: false,
      countryCode,
      vatNumber: stripCountryPrefix(vatNumber, countryCode),
      normalizedVat,
      providerUsed: 'stripe',
      error: error instanceof Error ? error.message : 'Stripe VAT validation failed',
    }
  } finally {
    if (customerID) {
      try {
        await args.stripe.customers.del(customerID)
      } catch {
        // best effort cleanup
      }
    }
  }
}

const fromTheVatAPIResult = (result: VatValidationResult): VatValidationEvidence => ({
  checkedAt: result.checkedAt,
  status: result.status,
  isValid: result.isValid,
  countryCode: result.countryCode,
  vatNumber: result.vatNumber,
  normalizedVat: result.normalizedVat,
  providerUsed: result.source === 'local-fallback' ? 'local-fallback' : 'thevatapi',
  error: result.error,
  rawProviderResponse: result.rawApiResponse,
})

export const validateVatWithProviders = async (args: {
  countryCode: string
  vatNumber: string
  stripe?: Stripe
}): Promise<VatValidationEvidence> => {
  if (args.stripe) {
    const stripeResult = await validateViaStripeTaxID({
      stripe: args.stripe,
      countryCode: args.countryCode,
      vatNumber: args.vatNumber,
    })

    if (stripeResult.status === 'valid' || stripeResult.status === 'invalid') {
      return stripeResult
    }
  }

  const fallbackResult = await validateVatNumber({
    countryCode: args.countryCode,
    vatNumber: args.vatNumber,
  })

  return fromTheVatAPIResult(fallbackResult)
}
