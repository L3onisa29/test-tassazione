import type { ReactNode } from 'react'

import { RenderParams } from '@/components/RenderParams'
import { AccountNav } from '@/components/AccountNav'
import { getRequestUser } from '@/utilities/getRequestContext'

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await getRequestUser()

  return (
    <div>
      <div className="container">
        <RenderParams className="" />
      </div>

      <div className="container mt-16 pb-8 flex gap-8">
        {user && <AccountNav className="max-w-62 grow flex-col items-start gap-4 hidden md:flex" />}

        <div className="flex flex-col gap-12 grow">{children}</div>
      </div>
    </div>
  )
}
