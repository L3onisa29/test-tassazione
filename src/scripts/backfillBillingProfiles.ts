import configPromise from '@payload-config'
import { getPayload } from 'payload'

type OfficeLike = {
  addressLine1?: string | null
  addressLine2?: string | null
  city?: string | null
  state?: string | null
  postalCode?: string | null
  country?: string | null
}

const normalizeCountry = (country?: string | null): string => (country || '').trim().toUpperCase()

const mergeOffice = (office?: OfficeLike | null, fallbackCountry?: string | null): OfficeLike => {
  return {
    addressLine1: office?.addressLine1 || null,
    addressLine2: office?.addressLine2 || null,
    city: office?.city || null,
    state: office?.state || null,
    postalCode: office?.postalCode || null,
    country: normalizeCountry(office?.country || fallbackCountry || '') || null,
  }
}

async function run(): Promise<void> {
  const payload = await getPayload({ config: configPromise })
  payload.logger.info('Starting customer billing profile backfill')

  let page = 1
  let updated = 0
  let scanned = 0

  while (true) {
    const result = await payload.find({
      collection: 'customer-profiles',
      overrideAccess: true,
      limit: 100,
      page,
      depth: 0,
    })

    for (const doc of result.docs) {
      scanned += 1
      const profile = doc as typeof doc & {
        billingProfile?: {
          legalName?: string | null
          fiscalCode?: string | null
          vatNumber?: string | null
          vatValidationStatus?: 'valid' | 'invalid' | 'not_checked' | 'error' | null
          vatCheckedAt?: string | null
          vatValidationSource?: string | null
          pec?: string | null
          sdiCode?: string | null
          companyOffices?: {
            main?: OfficeLike | null
            legal?: OfficeLike | null
            operational?: OfficeLike | null
          } | null
        } | null
        legalName?: string | null
        fiscalCode?: string | null
        vatNumber?: string | null
        vatValidationStatus?: 'valid' | 'invalid' | 'not_checked' | 'error' | null
        vatCheckedAt?: string | null
        vatValidationSource?: string | null
        pec?: string | null
        sdiCode?: string | null
        countryCode?: string | null
      }

      const nextBillingProfile = {
        legalName: profile.billingProfile?.legalName || profile.legalName || null,
        fiscalCode: profile.billingProfile?.fiscalCode || profile.fiscalCode || null,
        vatNumber: profile.billingProfile?.vatNumber || profile.vatNumber || null,
        vatValidationStatus:
          profile.billingProfile?.vatValidationStatus || profile.vatValidationStatus || 'not_checked',
        vatCheckedAt: profile.billingProfile?.vatCheckedAt || profile.vatCheckedAt || null,
        vatValidationSource:
          profile.billingProfile?.vatValidationSource || profile.vatValidationSource || null,
        pec: profile.billingProfile?.pec || profile.pec || null,
        sdiCode: profile.billingProfile?.sdiCode || profile.sdiCode || null,
        companyOffices: {
          main: mergeOffice(profile.billingProfile?.companyOffices?.main, profile.countryCode),
          legal: mergeOffice(profile.billingProfile?.companyOffices?.legal),
          operational: mergeOffice(profile.billingProfile?.companyOffices?.operational),
        },
      }

      await payload.update({
        collection: 'customer-profiles',
        id: profile.id,
        overrideAccess: true,
        data: {
          billingProfile: nextBillingProfile,
          legalName: nextBillingProfile.legalName,
          fiscalCode: nextBillingProfile.fiscalCode,
          vatNumber: nextBillingProfile.vatNumber,
          vatValidationStatus: nextBillingProfile.vatValidationStatus,
          vatCheckedAt: nextBillingProfile.vatCheckedAt,
          vatValidationSource: nextBillingProfile.vatValidationSource,
          pec: nextBillingProfile.pec,
          sdiCode: nextBillingProfile.sdiCode,
          countryCode: normalizeCountry(nextBillingProfile.companyOffices.main.country || 'IT'),
        },
      })

      updated += 1
    }

    if (page >= result.totalPages) break
    page += 1
  }

  payload.logger.info({ scanned, updated }, 'Customer billing profile backfill completed')
}

void run()
