import configPromise from '@payload-config'
import { checkRole } from '@/access/utilities'
import { buildOrdersCsv } from '@/lib/orders/csv'
import { getPayload } from 'payload'
import type { Where } from 'payload'
import { headers as getHeaders } from 'next/headers'
import path from 'path'
import { promises as fs } from 'fs'

type RequestBody = {
  fromDate?: string
  toDate?: string
  statuses?: string[]
}

export async function POST(request: Request): Promise<Response> {
  const payload = await getPayload({ config: configPromise })
  const headers = await getHeaders()
  const { user } = await payload.auth({ headers })

  if (!user || !checkRole(['admin'], user)) {
    return Response.json({ error: 'Admin access required.' }, { status: 403 })
  }

  const body = (await request.json().catch(() => ({}))) as RequestBody

  const where: Where[] = []

  if (body.fromDate) {
    where.push({
      createdAt: {
        greater_than_equal: body.fromDate,
      },
    } as Where)
  }

  if (body.toDate) {
    where.push({
      createdAt: {
        less_than_equal: body.toDate,
      },
    } as Where)
  }

  if (body.statuses && body.statuses.length > 0) {
    where.push({
      status: {
        in: body.statuses,
      },
    } as Where)
  }

  const ordersResult = await payload.find({
    collection: 'orders',
    depth: 2,
    limit: 1000,
    sort: 'createdAt',
    where: where.length > 0 ? { and: where } : undefined,
  })

  const { csv, checksum, rowsCount } = buildOrdersCsv(ordersResult.docs as never)

  const exportDir = path.resolve(process.cwd(), 'exports')
  await fs.mkdir(exportDir, { recursive: true })

  const filename = `orders-export-${Date.now()}.csv`
  const filePath = path.join(exportDir, filename)

  await fs.writeFile(filePath, csv, 'utf8')

  const exportDoc = await payload.create({
    collection: 'exports',
    data: {
      type: 'CSV_ERP',
      fromDate: body.fromDate,
      toDate: body.toDate,
      statuses: (body.statuses || []).map((status) => ({ status })),
      rowsCount,
      checksum,
      filePath,
      generatedBy: user.id,
      generatedAt: new Date().toISOString(),
    },
  })

  return Response.json({
    exportId: exportDoc.id,
    filePath,
    rowsCount,
    checksum,
  })
}
