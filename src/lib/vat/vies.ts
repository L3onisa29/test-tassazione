import { VatValidationStatus } from '@/lib/tax/engine'

const THEVATAPI_URL = 'https://api.thevatapi.com/validate'
const THEVATAPI_TIMEOUT_MS = 8000

export type VatValidationResult = {
  checkedAt: string
  countryCode: string
  /** Solo la parte numerica, senza prefisso paese (es. 12345678901) */
  vatNumber: string
  normalizedVat: string
  status: VatValidationStatus
  isValid: boolean
  source: 'thevatapi' | 'local-fallback'
  traderName?: string
  traderAddress?: string
  error?: string
  /** Response grezza da TheVatAPI per logging */
  rawApiResponse?: unknown
}

const normalizeCountryCode = (countryCode: string): string => countryCode.trim().toUpperCase()

const normalizeVat = (vatNumber: string): string => vatNumber.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()

/** Rimuove il prefisso paese dal numero VAT (es. IT12345678901 → 12345678901). Esportata per uso nel form. */
export const stripCountryPrefix = (vat: string, countryCode: string): string => {
  const up = vat.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const cc = countryCode.trim().toUpperCase()
  if (cc && up.startsWith(cc) && up.length > 2) return up.slice(2)
  return up
}

const validateViaTheVatAPI = async (
  normalizedVat: string,
  checkedAt: string,
  countryCode: string,
  vatNumberOnly: string,
): Promise<VatValidationResult> => {
  const apiKey = process.env.THEVATAPI_API_KEY
  if (!apiKey) {
    return {
      checkedAt,
      countryCode,
      vatNumber: stripCountryPrefix(vatNumberOnly, countryCode) || vatNumberOnly,
      normalizedVat,
      status: 'error',
      isValid: false,
      source: 'local-fallback',
      error: 'THEVATAPI_API_KEY non configurata',
    }
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), THEVATAPI_TIMEOUT_MS)

  try {
    const url = new URL(THEVATAPI_URL)
    url.searchParams.set('api_key', apiKey)
    url.searchParams.set('vat_number', normalizedVat)

    const res = await fetch(url.toString(), {
      cache: 'no-store',
      signal: controller.signal,
    })
    clearTimeout(timeoutId)

    const json = (await res.json()) as {
      success?: boolean
      message?: string
      code?: number
      data?: {
        valid?: boolean
        country?: string
        vat_number?: string
        company_name?: string
        address?: string
        cached?: boolean
      }
    }

    if (!res.ok || !json.success) {
      return {
        checkedAt,
        countryCode,
        vatNumber: stripCountryPrefix(vatNumberOnly, countryCode) || vatNumberOnly,
        normalizedVat,
        status: 'error',
        isValid: false,
        source: 'thevatapi',
        error: json.message || `TheVatAPI ha restituito ${res.status}`,
        rawApiResponse: json,
      }
    }

    const data = json.data
    if (!data) {
      return {
        checkedAt,
        countryCode,
        vatNumber: stripCountryPrefix(vatNumberOnly, countryCode) || vatNumberOnly,
        normalizedVat,
        status: 'error',
        isValid: false,
        source: 'thevatapi',
        error: 'Risposta TheVatAPI incompleta',
        rawApiResponse: json,
      }
    }

    const isValid = Boolean(data.valid)
    const returnedVat = data.vat_number ?? normalizedVat
    const returnedCountry = returnedVat.length >= 2 ? returnedVat.slice(0, 2) : countryCode
    const vatNumberWithoutPrefix = stripCountryPrefix(returnedVat, returnedCountry)

    return {
      checkedAt,
      countryCode: returnedCountry,
      vatNumber: vatNumberWithoutPrefix,
      normalizedVat: returnedVat,
      status: isValid ? 'valid' : 'invalid',
      isValid,
      source: 'thevatapi',
      traderName: data.company_name,
      traderAddress: data.address,
      rawApiResponse: json,
    }
  } catch (err) {
    clearTimeout(timeoutId)
    return {
      checkedAt,
      countryCode,
      vatNumber: stripCountryPrefix(vatNumberOnly, countryCode) || vatNumberOnly,
      normalizedVat,
      status: 'error',
      isValid: false,
      source: 'thevatapi',
      error: err instanceof Error ? err.message : 'Errore durante la verifica VAT',
    }
  }
}

export const validateVatNumber = async (args: {
  countryCode: string
  vatNumber: string
}): Promise<VatValidationResult> => {
  const checkedAt = new Date().toISOString()
  const countryCode = normalizeCountryCode(args.countryCode)
  const vatNumber = normalizeVat(args.vatNumber)
  const normalizedVat = `${countryCode}${vatNumber}`

  if (!countryCode || !vatNumber) {
    return {
      checkedAt,
      countryCode,
      vatNumber,
      normalizedVat,
      status: 'invalid',
      isValid: false,
      source: 'local-fallback',
      error: 'countryCode e vatNumber sono obbligatori',
    }
  }

  return validateViaTheVatAPI(normalizedVat, checkedAt, countryCode, vatNumber)
}
