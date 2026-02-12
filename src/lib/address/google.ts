export type AddressInput = {
  addressLine1?: string | null
  addressLine2?: string | null
  city?: string | null
  state?: string | null
  postalCode?: string | null
  country?: string | null
}

export type AddressValidationResult = {
  isDeliverable: boolean
  confidence: 'high' | 'medium' | 'low'
  provider: 'google' | 'local-fallback'
  normalizedAddress: {
    addressLine1?: string
    addressLine2?: string
    city?: string
    state?: string
    postalCode?: string
    country?: string
    formattedAddress?: string
  }
  providerRef?: string
  raw?: unknown
  error?: string
}

const normalizeString = (value?: string | null): string => (value || '').trim()

const mapLocalFallback = (input: AddressInput): AddressValidationResult => {
  const requiredFields = [input.addressLine1, input.city, input.postalCode, input.country]
  const isDeliverable = requiredFields.every((field) => normalizeString(field).length > 0)

  return {
    isDeliverable,
    confidence: isDeliverable ? 'medium' : 'low',
    provider: 'local-fallback',
    normalizedAddress: {
      addressLine1: normalizeString(input.addressLine1),
      addressLine2: normalizeString(input.addressLine2),
      city: normalizeString(input.city),
      state: normalizeString(input.state),
      postalCode: normalizeString(input.postalCode),
      country: normalizeString(input.country).toUpperCase(),
    },
  }
}

export const validateAddress = async (input: AddressInput): Promise<AddressValidationResult> => {
  const apiKey = process.env.GOOGLE_ADDRESS_VALIDATION_API_KEY

  if (!apiKey) {
    return mapLocalFallback(input)
  }

  const regionCode = normalizeString(input.country).toUpperCase()

  try {
    const response = await fetch(
      `https://addressvalidation.googleapis.com/v1:validateAddress?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          address: {
            addressLines: [normalizeString(input.addressLine1), normalizeString(input.addressLine2)].filter(
              Boolean,
            ),
            administrativeArea: normalizeString(input.state),
            locality: normalizeString(input.city),
            postalCode: normalizeString(input.postalCode),
            regionCode,
          },
        }),
        cache: 'no-store',
      },
    )

    if (!response.ok) {
      return {
        ...mapLocalFallback(input),
        error: `Google validation returned ${response.status}`,
      }
    }

    const payload = (await response.json()) as {
      result?: {
        verdict?: {
          addressComplete?: boolean
          hasUnconfirmedComponents?: boolean
          hasInferredComponents?: boolean
        }
        geocode?: {
          placeId?: string
        }
        address?: {
          formattedAddress?: string
          postalAddress?: {
            addressLines?: string[]
            locality?: string
            administrativeArea?: string
            postalCode?: string
            regionCode?: string
          }
        }
      }
    }

    const verdict = payload.result?.verdict
    const postalAddress = payload.result?.address?.postalAddress
    const addressLines = postalAddress?.addressLines || []

    const isDeliverable =
      Boolean(verdict?.addressComplete) && !Boolean(verdict?.hasUnconfirmedComponents)

    const confidence: AddressValidationResult['confidence'] = isDeliverable
      ? 'high'
      : verdict?.hasInferredComponents
        ? 'medium'
        : 'low'

    return {
      isDeliverable,
      confidence,
      provider: 'google',
      providerRef: payload.result?.geocode?.placeId,
      normalizedAddress: {
        addressLine1: addressLines[0],
        addressLine2: addressLines[1],
        city: postalAddress?.locality,
        state: postalAddress?.administrativeArea,
        postalCode: postalAddress?.postalCode,
        country: postalAddress?.regionCode,
        formattedAddress: payload.result?.address?.formattedAddress,
      },
      raw: payload,
    }
  } catch (error) {
    return {
      ...mapLocalFallback(input),
      error: error instanceof Error ? error.message : 'Unknown address validation error',
    }
  }
}
