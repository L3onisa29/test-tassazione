import { describe, expect, it } from 'vitest'

import { classifyTransaction } from '@/lib/tax/regimes'

describe('tax regimes classifier', () => {
  it('classifies domestic IT transactions', () => {
    const result = classifyTransaction({
      customerCountry: 'IT',
      shippingCountry: 'IT',
      customerType: 'B2C',
      vatValidationStatus: 'not_checked',
    })

    expect(result.regime).toBe('domestic')
  })

  it('classifies OSS for EU B2C cross-border', () => {
    const result = classifyTransaction({
      customerCountry: 'IT',
      shippingCountry: 'FR',
      customerType: 'B2C',
      vatValidationStatus: 'not_checked',
    })

    expect(result.regime).toBe('oss')
  })

  it('classifies reverse charge for B2B EU with valid VAT', () => {
    const result = classifyTransaction({
      customerCountry: 'DE',
      shippingCountry: 'DE',
      customerType: 'B2B',
      vatValidationStatus: 'valid',
      vatNumber: 'DE123456789',
    })

    expect(result.regime).toBe('reverse_charge')
  })

  it('classifies export for non-EU shipping country', () => {
    const result = classifyTransaction({
      customerCountry: 'IT',
      shippingCountry: 'US',
      customerType: 'B2C',
      vatValidationStatus: 'not_checked',
    })

    expect(result.regime).toBe('export')
  })
})
