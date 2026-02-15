'use client'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Address } from '@/payload-types'
import {
  AddressFieldKey,
  normalizeCountryCode,
} from '@/components/checkout/utils/address'
import React from 'react'

type AddressFieldsProps = {
  address: Partial<Address>
  disabled?: boolean
  heading: string
  onChange: (field: AddressFieldKey, value: string) => void
}

export const AddressFields: React.FC<AddressFieldsProps> = ({
  address,
  disabled = false,
  heading,
  onChange,
}) => {
  return (
    <div className="rounded-lg border p-4">
      <h3 className="font-medium text-lg mb-4">{heading}</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor={`${heading}-firstName`}>First name</Label>
          <Input
            id={`${heading}-firstName`}
            disabled={disabled}
            value={address.firstName || ''}
            onChange={(event) => onChange('firstName', event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${heading}-lastName`}>Last name</Label>
          <Input
            id={`${heading}-lastName`}
            disabled={disabled}
            value={address.lastName || ''}
            onChange={(event) => onChange('lastName', event.target.value)}
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor={`${heading}-company`}>Company</Label>
          <Input
            id={`${heading}-company`}
            disabled={disabled}
            value={address.company || ''}
            onChange={(event) => onChange('company', event.target.value)}
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor={`${heading}-addressLine1`}>Address line 1 *</Label>
          <Input
            id={`${heading}-addressLine1`}
            disabled={disabled}
            value={address.addressLine1 || ''}
            onChange={(event) => onChange('addressLine1', event.target.value)}
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor={`${heading}-addressLine2`}>Address line 2</Label>
          <Input
            id={`${heading}-addressLine2`}
            disabled={disabled}
            value={address.addressLine2 || ''}
            onChange={(event) => onChange('addressLine2', event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${heading}-city`}>City *</Label>
          <Input
            id={`${heading}-city`}
            disabled={disabled}
            value={address.city || ''}
            onChange={(event) => onChange('city', event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${heading}-state`}>State</Label>
          <Input
            id={`${heading}-state`}
            disabled={disabled}
            value={address.state || ''}
            onChange={(event) => onChange('state', event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${heading}-postalCode`}>Postal code *</Label>
          <Input
            id={`${heading}-postalCode`}
            disabled={disabled}
            value={address.postalCode || ''}
            onChange={(event) => onChange('postalCode', event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${heading}-country`}>Country (ISO-2) *</Label>
          <Input
            id={`${heading}-country`}
            disabled={disabled}
            value={address.country || ''}
            onChange={(event) => onChange('country', normalizeCountryCode(event.target.value))}
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor={`${heading}-phone`}>Phone</Label>
          <Input
            id={`${heading}-phone`}
            disabled={disabled}
            value={address.phone || ''}
            onChange={(event) => onChange('phone', event.target.value)}
          />
        </div>
      </div>
    </div>
  )
}
