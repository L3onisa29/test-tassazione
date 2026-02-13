'use client'

import { AddressItem } from '@/components/addresses/AddressItem'
import { CreateAddressModal } from '@/components/addresses/CreateAddressModal'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Address } from '@/payload-types'
import { useAddresses } from '@payloadcms/plugin-ecommerce/client/react'
import { useState } from 'react'

type Props = {
  selectedAddress?: Address
  setAddress: React.Dispatch<React.SetStateAction<Partial<Address> | undefined>>
  heading?: string
  description?: string
  setSubmit?: React.Dispatch<React.SetStateAction<() => void | Promise<void>>>
  /** Testo del pulsante che apre il modal di selezione */
  triggerText?: string
  /** Se true, mostra solo il pulsante senza heading/description */
  compact?: boolean
  /** Modal (default) o lista inline */
  mode?: 'modal' | 'inline'
  /** Callback invocata dopo la selezione di un indirizzo */
  onAddressSelected?: () => void
  disabled?: boolean
}

export const CheckoutAddresses: React.FC<Props> = ({
  setAddress,
  heading = 'Addresses',
  description = 'Please select or add your shipping and billing addresses.',
  triggerText = 'Select an address',
  compact = false,
  mode = 'modal',
  onAddressSelected,
  disabled = false,
}) => {
  const { addresses } = useAddresses()

  if (!addresses || addresses.length === 0) {
    return (
      <CreateAddressModal
        buttonText="Add address"
        disabled={disabled}
        callback={(address) => {
          setAddress(address)
          onAddressSelected?.()
        }}
      />
    )
  }

  const selector =
    mode === 'inline' ? (
      <AddressesInline
        setAddress={setAddress}
        onAddressSelected={onAddressSelected}
        disabled={disabled}
      />
    ) : (
      <AddressesModal
        setAddress={setAddress}
        triggerText={triggerText}
        onAddressSelected={onAddressSelected}
        disabled={disabled}
      />
    )

  if (compact) {
    return selector
  }

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h3 className="text-xl font-medium mb-2">{heading}</h3>
        <p className="text-muted-foreground">{description}</p>
      </div>
      {selector}
    </div>
  )
}

const AddressesModal: React.FC<
  Pick<Props, 'setAddress' | 'onAddressSelected'> & { triggerText?: string; disabled?: boolean }
> = ({ setAddress, onAddressSelected, triggerText = 'Select an address', disabled = false }) => {
  const [open, setOpen] = useState(false)
  const handleOpenChange = (state: boolean) => {
    setOpen(state)
  }

  const closeModal = () => {
    setOpen(false)
  }
  const { addresses } = useAddresses()

  if (!addresses || addresses.length === 0) {
    return <p>No addresses found. Please add an address.</p>
  }

  const sortedAddresses = [...addresses].sort((a, b) => {
    const aDefault = a.isDefault ? 1 : 0
    const bDefault = b.isDefault ? 1 : 0
    return bDefault - aDefault
  })

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant={'outline'} disabled={disabled}>
          {triggerText}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{'Select an address'}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-12">
          <ul className="flex flex-col gap-8">
            {sortedAddresses.map((address) => (
              <li key={address.id} className="border-b pb-8 last:border-none">
                <AddressItem
                  address={address}
                  beforeActions={
                    <Button
                      onClick={(e) => {
                        e.preventDefault()
                        setAddress(address)
                        onAddressSelected?.()
                        closeModal()
                      }}
                    >
                      Select
                    </Button>
                  }
                />
              </li>
            ))}
          </ul>

          <CreateAddressModal
            buttonText="Add address"
            disabled={disabled}
            callback={(address) => {
              setAddress(address)
              onAddressSelected?.()
              closeModal()
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

const AddressesInline: React.FC<Pick<Props, 'setAddress' | 'onAddressSelected' | 'disabled'>> = ({
  setAddress,
  onAddressSelected,
  disabled = false,
}) => {
  const { addresses } = useAddresses()

  if (!addresses || addresses.length === 0) {
    return (
      <CreateAddressModal
        buttonText="Add address"
        disabled={disabled}
        callback={(address) => {
          setAddress(address)
          onAddressSelected?.()
        }}
      />
    )
  }

  const sortedAddresses = [...addresses].sort((a, b) => {
    const aDefault = a.isDefault ? 1 : 0
    const bDefault = b.isDefault ? 1 : 0
    return bDefault - aDefault
  })

  return (
    <div className="flex flex-col gap-6">
      <ul className="flex flex-col gap-6">
        {sortedAddresses.map((address) => (
          <li key={address.id} className="border-b pb-6 last:border-none">
            <AddressItem
              address={address}
              beforeActions={
                <Button
                  disabled={disabled}
                  onClick={(e) => {
                    e.preventDefault()
                    setAddress(address)
                    onAddressSelected?.()
                  }}
                >
                  Select
                </Button>
              }
            />
          </li>
        ))}
      </ul>

      <CreateAddressModal
        buttonText="Add address"
        disabled={disabled}
        callback={(address) => {
          setAddress(address)
          onAddressSelected?.()
        }}
      />
    </div>
  )
}
