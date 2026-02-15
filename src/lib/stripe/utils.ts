export const toStringID = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (value && typeof value === 'object' && 'id' in value) {
    const nested = (value as { id?: string | number | null }).id
    if (typeof nested === 'string') return nested
    if (typeof nested === 'number') return String(nested)
  }
  return undefined
}

export const toRelationID = (value: unknown): string | number | undefined => {
  if (typeof value === 'string' || typeof value === 'number') return value
  if (value && typeof value === 'object' && 'id' in value) {
    const nested = (value as { id?: string | number | null }).id
    if (typeof nested === 'string' || typeof nested === 'number') return nested
  }
  return undefined
}

export const toNumericID = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  if (value && typeof value === 'object' && 'id' in value) {
    const nested = (value as { id?: string | number | null }).id
    if (typeof nested === 'number' && Number.isFinite(nested)) return nested
    if (typeof nested === 'string') {
      const parsed = Number(nested)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}

export const safeJSONParse = <T>(value?: string | null): T | undefined => {
  if (!value) return undefined
  try {
    return JSON.parse(value) as T
  } catch {
    return undefined
  }
}

export const isLikelyDuplicateKeyError = (
  error: unknown,
  fields: string[],
): boolean => {
  if (!(error instanceof Error)) return false

  const message = error.message.toLowerCase()
  if (!message.includes('duplicate') && !message.includes('unique')) {
    return false
  }

  return fields.some((field) => message.includes(field.toLowerCase()))
}
