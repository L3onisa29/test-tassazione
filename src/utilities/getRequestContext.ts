import configPromise from '@payload-config'
import { headers as getHeaders } from 'next/headers'
import { cache } from 'react'
import { getPayload, type Payload, type TypedUser } from 'payload'

type RequestContext = {
  payload: Payload
  user: TypedUser | null
}

export const getRequestContext = cache(async (): Promise<RequestContext> => {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  return {
    payload,
    user,
  }
})

export const getRequestUser = async (): Promise<TypedUser | null> => {
  const { user } = await getRequestContext()
  return user
}
