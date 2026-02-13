'use client'

import { FormItem } from '@/components/forms/FormItem'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { isEUCountry } from '@/lib/tax/euCountries'
import { stripCountryPrefix } from '@/lib/vat/vies'
import { useAuth } from '@/providers/Auth'
import { getClientSideURL } from '@/utilities/getURL'
import { defaultCountries as allCountries } from '@payloadcms/plugin-ecommerce/client/react'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

type BillingProfileData = {
  legalName?: string | null
  vatNumber?: string | null
  vatValidationStatus?: 'valid' | 'invalid' | 'not_checked' | 'error' | null
  vatCheckedAt?: string | null
  pec?: string | null
  companyOffices?: {
    main?: {
      addressLine1?: string | null
      addressLine2?: string | null
      city?: string | null
      state?: string | null
      postalCode?: string | null
      country?: string | null
    } | null
  } | null
}

type ProfileDoc = {
  id: number
  customerType?: 'B2B' | 'B2C' | null
  countryCode?: string | null
  vatNumber?: string | null
  vatValidationStatus?: 'valid' | 'invalid' | 'not_checked' | 'error' | null
  vatCheckedAt?: string | null
  legalName?: string | null
  pec?: string | null
  billingProfile?: BillingProfileData | null
}

type FormData = {
  customerType: 'B2B' | 'B2C'
  countryCode: string
  billingLegalName: string
  billingAddressLine1: string
  billingAddressLine2: string
  billingCity: string
  billingState: string
  billingPostalCode: string
  vatNumber: string
  pec: string
}

const normalizeCountry = (country?: string | null): string => (country || '').trim().toUpperCase()
const toNullIfEmpty = (value?: string | null): string | null => {
  const normalized = (value || '').trim()
  return normalized || null
}

const getCountryLabel = (value: string): string => {
  const item = allCountries.find((entry) => {
    const code = typeof entry === 'string' ? entry : entry.value
    return code === value
  })
  if (!item) return value
  if (typeof item === 'string') return item
  return typeof item.label === 'string' ? item.label : item.value
}

export const CustomerProfileForm: React.FC = () => {
  const { user } = useAuth()
  const router = useRouter()
  const [profile, setProfile] = useState<ProfileDoc | null>(null)
  const [loading, setLoading] = useState(true)
  const [validatingVat, setValidatingVat] = useState(false)

  const {
    formState: { isSubmitting, isDirty },
    handleSubmit,
    register,
    reset,
    setValue,
    watch,
  } = useForm<FormData>({
    defaultValues: {
      customerType: 'B2C',
      countryCode: 'IT',
      billingLegalName: '',
      billingAddressLine1: '',
      billingAddressLine2: '',
      billingCity: '',
      billingState: '',
      billingPostalCode: '',
      vatNumber: '',
      pec: '',
    },
  })

  const customerType = watch('customerType') === 'B2B' ? 'B2B' : 'B2C'
  const countryCode = watch('countryCode')
  const vatNumber = watch('vatNumber')
  const isB2B = customerType === 'B2B'
  const isCountryEU = isEUCountry(countryCode)

  const fetchProfile = useCallback(async () => {
    if (!user) return

    setLoading(true)
    try {
      const baseUrl = getClientSideURL() || process.env.NEXT_PUBLIC_SERVER_URL
      const response = await fetch(`${baseUrl}/api/customer-profiles/me`, {
        credentials: 'include',
      })

      if (!response.ok) {
        setProfile(null)
        return
      }

      const json = (await response.json()) as { doc: ProfileDoc | null }
      if (!json.doc) {
        setProfile(null)
        return
      }

      const doc = json.doc
      setProfile(doc)

      const profileCountry =
        normalizeCountry(doc.billingProfile?.companyOffices?.main?.country) ||
        normalizeCountry(doc.countryCode) ||
        'IT'

      reset({
        customerType: doc.customerType === 'B2B' ? 'B2B' : 'B2C',
        countryCode: profileCountry,
        billingLegalName: doc.billingProfile?.legalName || doc.legalName || '',
        billingAddressLine1: doc.billingProfile?.companyOffices?.main?.addressLine1 || '',
        billingAddressLine2: doc.billingProfile?.companyOffices?.main?.addressLine2 || '',
        billingCity: doc.billingProfile?.companyOffices?.main?.city || '',
        billingState: doc.billingProfile?.companyOffices?.main?.state || '',
        billingPostalCode: doc.billingProfile?.companyOffices?.main?.postalCode || '',
        vatNumber: stripCountryPrefix(doc.billingProfile?.vatNumber || doc.vatNumber || '', profileCountry),
        pec: doc.billingProfile?.pec || doc.pec || '',
      })
    } catch {
      setProfile(null)
    } finally {
      setLoading(false)
    }
  }, [user, reset])

  useEffect(() => {
    if (user === null) {
      router.push(
        `/login?error=${encodeURIComponent('Accesso richiesto.')}&redirect=${encodeURIComponent('/account')}`,
      )
      return
    }

    if (user) {
      void fetchProfile()
    }
  }, [user, router, fetchProfile])

  const onSave = useCallback(
    async (data: FormData) => {
      if (!profile?.id) {
        toast.error("Profilo non trovato. Contatta l'assistenza.")
        return
      }

      const normalizedCountry = normalizeCountry(data.countryCode || 'IT')
      const baseUrl = getClientSideURL() || process.env.NEXT_PUBLIC_SERVER_URL
      const vatToSave =
        data.customerType === 'B2B' && data.vatNumber.trim()
          ? stripCountryPrefix(data.vatNumber.trim(), normalizedCountry)
          : null

      const billingProfile = {
        legalName: toNullIfEmpty(data.billingLegalName),
        vatNumber: vatToSave,
        fiscalCode: null,
        pec: data.customerType === 'B2B' ? toNullIfEmpty(data.pec) : null,
        sdiCode: null,
        companyOffices: {
          main: {
            addressLine1: toNullIfEmpty(data.billingAddressLine1),
            addressLine2: toNullIfEmpty(data.billingAddressLine2),
            city: toNullIfEmpty(data.billingCity),
            state: toNullIfEmpty(data.billingState),
            postalCode: toNullIfEmpty(data.billingPostalCode),
            country: normalizedCountry,
          },
        },
      }

      const response = await fetch(`${baseUrl}/api/customer-profiles/${profile.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerType: data.customerType,
          countryCode: normalizedCountry,
          legalName: billingProfile.legalName,
          vatNumber: billingProfile.vatNumber,
          pec: billingProfile.pec,
          fiscalCode: null,
          sdiCode: null,
          billingProfile,
        }),
      })

      if (!response.ok) {
        toast.error('Impossibile aggiornare il profilo di fatturazione.')
        return
      }

      toast.success('Profilo di fatturazione aggiornato.')
      void fetchProfile()
      reset(data, { keepValues: true })
    },
    [profile?.id, fetchProfile, reset],
  )

  const onVerifyVat = useCallback(async () => {
    if (!profile?.id) {
      toast.error('Profilo non disponibile.')
      return
    }

    const normalizedCountry = normalizeCountry(countryCode || profile.countryCode)

    if (!normalizedCountry || !vatNumber.trim()) {
      toast.error('Inserisci paese azienda e partita IVA.')
      return
    }

    if (!isEUCountry(normalizedCountry)) {
      toast.error('La validazione VIES è disponibile solo per paesi UE.')
      return
    }

    setValidatingVat(true)
    try {
      const baseUrl = getClientSideURL() || process.env.NEXT_PUBLIC_SERVER_URL
      const vatNumberOnly = stripCountryPrefix(vatNumber.trim(), normalizedCountry)
      const response = await fetch(`${baseUrl}/api/vat/validate`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          countryCode: normalizedCountry,
          vatNumber: vatNumberOnly,
          customerProfileID: profile.id,
        }),
      })

      const result = (await response.json()) as {
        isValid?: boolean
        status?: string
        error?: string
      }

      if (result.isValid) toast.success('Partita IVA verificata e valida.')
      else if (result.status === 'invalid') toast.error('Partita IVA non valida.')
      else if (result.error) toast.error(result.error)
      else toast.error('Verifica non riuscita.')

      void fetchProfile()
    } catch {
      toast.error('Errore durante la verifica.')
    } finally {
      setValidatingVat(false)
    }
  }, [profile?.id, profile?.countryCode, countryCode, vatNumber, fetchProfile])

  if (loading) {
    return <p className="text-muted-foreground">Caricamento profilo fatturazione...</p>
  }

  if (!profile) {
    return (
      <p className="text-muted-foreground">
        Il profilo fiscale viene creato automaticamente alla registrazione. Se non lo vedi, prova a
        effettuare nuovamente l&apos;accesso.
      </p>
    )
  }

  return (
    <form className="max-w-xl space-y-8" onSubmit={handleSubmit(onSave)}>
      <div className="flex flex-col gap-6">
        <FormItem>
          <Label htmlFor="customerType">Tipo acquirente</Label>
          <Select
            value={customerType}
            onValueChange={(value) =>
              setValue('customerType', value as 'B2B' | 'B2C', { shouldDirty: true })
            }
          >
            <SelectTrigger id="customerType">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="B2C">Privato</SelectItem>
              <SelectItem value="B2B">Azienda</SelectItem>
            </SelectContent>
          </Select>
        </FormItem>

        <FormItem>
          <Label htmlFor="countryCode">{isB2B ? 'Paese azienda' : 'Paese'}</Label>
          <Select
            value={countryCode}
            onValueChange={(value) => setValue('countryCode', value, { shouldDirty: true })}
          >
            <SelectTrigger id="countryCode">
              <SelectValue placeholder="Seleziona paese" />
            </SelectTrigger>
            <SelectContent>
              {allCountries.map((country) => {
                const value = typeof country === 'string' ? country : country.value
                return (
                  <SelectItem key={value} value={value}>
                    {getCountryLabel(value)}
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
        </FormItem>

        <div className="rounded-lg border p-4 space-y-4">
          <h3 className="font-medium">{isB2B ? 'Dati azienda' : 'Dati privato'}</h3>

          <FormItem>
            <Label htmlFor="billingLegalName">{isB2B ? 'Ragione sociale' : 'Nome e cognome'}</Label>
            <Input id="billingLegalName" {...register('billingLegalName')} />
          </FormItem>

          <div className="grid gap-4 md:grid-cols-2">
            <FormItem className="md:col-span-2">
              <Label htmlFor="billingAddressLine1">
                {isB2B ? 'Indirizzo azienda (linea 1)' : 'Indirizzo (linea 1)'}
              </Label>
              <Input id="billingAddressLine1" {...register('billingAddressLine1')} />
            </FormItem>

            <FormItem className="md:col-span-2">
              <Label htmlFor="billingAddressLine2">Indirizzo (linea 2)</Label>
              <Input id="billingAddressLine2" {...register('billingAddressLine2')} />
            </FormItem>

            <FormItem>
              <Label htmlFor="billingCity">Citta</Label>
              <Input id="billingCity" {...register('billingCity')} />
            </FormItem>

            <FormItem>
              <Label htmlFor="billingState">Provincia / Stato</Label>
              <Input id="billingState" {...register('billingState')} />
            </FormItem>

            <FormItem>
              <Label htmlFor="billingPostalCode">CAP</Label>
              <Input id="billingPostalCode" {...register('billingPostalCode')} />
            </FormItem>
          </div>

          {isB2B && (
            <>
              <FormItem>
                <Label htmlFor="vatNumber">Partita IVA</Label>
                <Input id="vatNumber" {...register('vatNumber')} />
                {profile.vatValidationStatus && profile.vatValidationStatus !== 'not_checked' && (
                  <p className="text-sm text-muted-foreground mt-1">
                    Stato: {profile.vatValidationStatus === 'valid' ? 'Valida' : 'Non valida'}
                    {profile.vatCheckedAt &&
                      ` (verificata il ${new Date(profile.vatCheckedAt).toLocaleDateString('it-IT')})`}
                  </p>
                )}
              </FormItem>
              <FormItem>
                <Label htmlFor="pec">PEC</Label>
                <Input id="pec" {...register('pec')} />
              </FormItem>

              <Button
                type="button"
                variant="outline"
                onClick={onVerifyVat}
                disabled={validatingVat || !vatNumber || !isCountryEU}
              >
                {validatingVat ? 'Verifica in corso...' : 'Verifica P.IVA (VIES)'}
              </Button>

              {!isCountryEU && (
                <p className="text-sm text-muted-foreground">
                  Verifica VIES disponibile solo per paesi UE.
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <Button disabled={isSubmitting || !isDirty} type="submit" variant="default">
        {isSubmitting ? 'Salvataggio...' : 'Salva profilo fatturazione'}
      </Button>
    </form>
  )
}
