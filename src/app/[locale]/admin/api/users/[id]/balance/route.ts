import type { NextRequest } from 'next/server'

import { NextResponse } from 'next/server'
import { z } from 'zod'

import { DEFAULT_ERROR_MESSAGE } from '@/lib/constants'
import { adjustUserBalance, AdminBalanceError } from '@/lib/db/queries/market-admin'
import { UserRepository } from '@/lib/db/queries/user'

const balanceSchema = z.object({
  mode: z.enum(['set', 'add', 'remove']),
  amountCents: z.number().int().min(0).max(1_000_000_000_000),
})

interface AdminUserBalanceRouteProps {
  params: Promise<{
    id: string
    locale: string
  }>
}

export async function PATCH(request: NextRequest, { params }: AdminUserBalanceRouteProps) {
  try {
    const currentUser = await UserRepository.getCurrentUser({ minimal: true })
    if (!currentUser || !currentUser.is_admin) {
      return NextResponse.json({ error: 'Unauthenticated.' }, { status: 401 })
    }

    const { id } = await params
    const payload = await request.json().catch(() => null)
    const parsed = balanceSchema.safeParse(payload)

    if (!parsed.success) {
      return NextResponse.json({ error: 'Informe um valor válido, em reais.' }, { status: 400 })
    }

    const result = await adjustUserBalance({
      userId: id,
      mode: parsed.data.mode,
      amountCents: parsed.data.amountCents,
      adminUserId: currentUser.id,
    })

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) {
    if (error instanceof AdminBalanceError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    console.error('API Error:', error)
    return NextResponse.json({ error: DEFAULT_ERROR_MESSAGE }, { status: 500 })
  }
}
