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
import { useAuth } from '@/providers/Auth'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { getClientSideURL } from '@/utilities/getURL'
import { isEUCountry } from '@/lib/tax/euCountries'
import { stripCountryPrefix } from '@/lib/vat/vies'
import { defaultCountries as allCountries } from '@payloadcms/plugin-ecommerce/client/react'

type FormData = {
  customerType: 'B2B' | 'B2C'
  countryCode: string
  vatNumber: string
}

type ProfileDoc = {
  id: number
  customerType?: 'B2B' | 'B2C' | null
  countryCode?: string | null
  vatNumber?: string | null
  vatValidationStatus?: 'valid' | 'invalid' | 'not_checked' | 'error' | null
  vatCheckedAt?: string | null
  legalName?: string | null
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
      vatNumber: '',
    },
  })

  const customerTypeRaw = watch('customerType')
  const customerType: 'B2B' | 'B2C' =
    customerTypeRaw === 'B2B' ? 'B2B' : 'B2C'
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
      if (json.doc) {
        setProfile(json.doc)
        const profileType = json.doc.customerType
        const initialCustomerType: 'B2B' | 'B2C' =
          profileType === 'B2B' ? 'B2B' : 'B2C'
        const profileCountry = json.doc.countryCode || 'IT'
        const vatDisplay = stripCountryPrefix(json.doc.vatNumber || '', profileCountry)
        reset({
          customerType: initialCustomerType,
          countryCode: profileCountry,
          vatNumber: vatDisplay,
        })
      } else {
        setProfile(null)
      }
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
        toast.error('Profilo non trovato. Contatta l\'assistenza.')
        return
      }

      const baseUrl = getClientSideURL() || process.env.NEXT_PUBLIC_SERVER_URL
      const vatToSave =
        isB2B && isCountryEU
          ? stripCountryPrefix(data.vatNumber || '', data.countryCode || '') || null
          : null

      const response = await fetch(`${baseUrl}/api/customer-profiles/${profile.id}`, {
        body: JSON.stringify({
          customerType: data.customerType,
          countryCode: data.countryCode || undefined,
          vatNumber: vatToSave,
          ...(isB2B && !isCountryEU ? { vatValidationStatus: 'not_checked' as const } : {}),
        }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'PATCH',
      })

      if (response.ok) {
        toast.success('Profilo fiscale aggiornato.')
        void fetchProfile()
        reset(data, { keepValues: true })
      } else {
        toast.error('Impossibile aggiornare il profilo.')
      }
    },
    [profile?.id, isB2B, isCountryEU, reset, fetchProfile],
  )

  const onVerifyVat = useCallback(async () => {
    if (!countryCode?.trim() || !vatNumber?.trim()) {
      toast.error('Inserisci paese e numero di partita IVA.')
      return
    }

    if (!isEUCountry(countryCode)) {
      toast.error('La validazione VIES è disponibile solo per paesi UE.')
      return
    }

    setValidatingVat(true)
    try {
      const baseUrl = getClientSideURL() || process.env.NEXT_PUBLIC_SERVER_URL
      const vatNumberOnly = stripCountryPrefix(vatNumber.trim(), countryCode)
      const response = await fetch(`${baseUrl}/api/vat/validate`, {
        body: JSON.stringify({
          countryCode: countryCode.trim().toUpperCase(),
          vatNumber: vatNumberOnly,
          customerProfileID: profile?.id,
        }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })

      const result = (await response.json()) as {
        isValid?: boolean
        status?: string
        error?: string
      }

      if (result.isValid) {
        toast.success('Partita IVA verificata e valida.')
      } else if (result.status === 'invalid') {
        toast.error('Partita IVA non valida.')
      } else if (result.error) {
        toast.error(result.error)
      } else {
        toast.error('Verifica non riuscita.')
      }

      void fetchProfile()
    } catch {
      toast.error('Errore durante la verifica.')
    } finally {
      setValidatingVat(false)
    }
  }, [countryCode, vatNumber, profile?.id, fetchProfile])

  /** Aggiorna l'input P.IVA se l'utente ha inserito il prefisso paese: mantiene solo il numero */
  const onVatNumberBlur = useCallback(() => {
    if (!countryCode || !vatNumber) return
    const trimmed = vatNumber.trim().replace(/[^a-zA-Z0-9]/g, '')
    const withoutPrefix = stripCountryPrefix(trimmed, countryCode)
    if (withoutPrefix !== trimmed && withoutPrefix !== vatNumber) {
      setValue('vatNumber', withoutPrefix, { shouldDirty: true })
    }
  }, [countryCode, vatNumber, setValue])

  if (loading) {
    return <p className="text-muted-foreground">Caricamento profilo fiscale...</p>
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
    <form className="max-w-xl" onSubmit={handleSubmit(onSave)}>
      <div className="flex flex-col gap-8 mb-8">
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
              <SelectItem value="B2C">Privato (B2C)</SelectItem>
              <SelectItem value="B2B">Azienda (B2B)</SelectItem>
            </SelectContent>
          </Select>
        </FormItem>

        {isB2B && (
          <>
            <FormItem>
              <Label htmlFor="countryCode">Paese azienda</Label>
              <Select
                value={countryCode}
                onValueChange={(value) =>
                  setValue('countryCode', value, { shouldDirty: true })
                }
              >
                <SelectTrigger id="countryCode">
                  <SelectValue placeholder="Seleziona paese" />
                </SelectTrigger>
                <SelectContent>
                  {allCountries.map((country) => {
                    const value = typeof country === 'string' ? country : country.value
                    const label =
                      typeof country === 'string'
                        ? country
                        : typeof country.label === 'string'
                          ? country.label
                          : value
                    return (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </FormItem>

            {isCountryEU ? (
              <>
                <FormItem>
                  <Label htmlFor="vatNumber">Partita IVA</Label>
                  <Input
                    id="vatNumber"
                    {...((): React.ComponentProps<typeof Input> => {
                      const r = register('vatNumber')
                      return {
                        ...r,
                        onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
                          r.onBlur(e)
                          onVatNumberBlur()
                        },
                        placeholder: 'es. 12345678901 (senza prefisso paese)',
                      }
                    })()}
                  />
                  {profile.vatValidationStatus && profile.vatValidationStatus !== 'not_checked' && (
                    <p className="text-sm text-muted-foreground mt-1">
                      Stato: {profile.vatValidationStatus === 'valid' ? 'Valida' : 'Non valida'}
                      {profile.vatCheckedAt &&
                        ` (verificata il ${new Date(profile.vatCheckedAt).toLocaleDateString('it-IT')})`}
                    </p>
                  )}
                </FormItem>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onVerifyVat}
                    disabled={validatingVat || !countryCode || !vatNumber}
                  >
                    {validatingVat ? 'Verifica in corso...' : 'Verifica P.IVA'}
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                La P.IVA UE non è richiesta per paesi extra-UE (export). Per spedizioni fuori UE
                non si applica IVA italiana.
              </p>
            )}
          </>
        )}
      </div>

      <Button disabled={isSubmitting || !isDirty} type="submit" variant="default">
        {isSubmitting ? 'Salvataggio...' : 'Salva profilo fiscale'}
      </Button>
    </form>
  )
}
