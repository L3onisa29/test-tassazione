/** Paesi UE (codici ISO 3166-1 alpha-2). Usato per validazione P.IVA VIES e logica fiscale. */
export const EU_COUNTRY_CODES = new Set([
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
])

export const isEUCountry = (countryCode: string | null | undefined): boolean => {
  const code = (countryCode || '').trim().toUpperCase()
  return code !== '' && EU_COUNTRY_CODES.has(code)
}
