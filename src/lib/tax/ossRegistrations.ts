import Stripe from 'stripe'

export type OSSRegistrationStatus = 'active' | 'missing' | 'unchecked' | 'not_applicable'

export const verifyOSSRegistration = async (args: {
  stripe?: Stripe
  countryCode: string
}): Promise<OSSRegistrationStatus> => {
  const countryCode = (args.countryCode || '').trim().toUpperCase()

  if (!countryCode || countryCode === 'IT') {
    return 'not_applicable'
  }

  if (!args.stripe) {
    return 'unchecked'
  }

  let startingAfter: string | undefined

  while (true) {
    const registrations = await args.stripe.tax.registrations.list({
      limit: 100,
      starting_after: startingAfter,
    })

    const found = registrations.data.some((registration) => {
      return registration.country === countryCode && registration.status === 'active'
    })

    if (found) {
      return 'active'
    }

    if (!registrations.has_more || registrations.data.length === 0) {
      break
    }

    startingAfter = registrations.data[registrations.data.length - 1]?.id
  }

  return 'missing'
}
