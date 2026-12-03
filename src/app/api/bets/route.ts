import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'

import { cacheTags } from '@/lib/cache-tags'
import { UserRepository } from '@/lib/db/queries/user'
import { getConditionPoolDetail, getPositionsForCondition, getWalletBalanceCents, placeBet } from '@/lib/parimutuel'
import { isSameOriginRequest } from '@/lib/same-origin'

const MAX_BET_CENTS = 100_000_00

export async function GET(request: Request) {
  const user = await UserRepository.getCurrentUser({ minimal: true })
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  const conditionId = searchParams.get('conditionId')?.trim() ?? ''

  if (!conditionId) {
    return NextResponse.json({ error: 'conditionId is required' }, { status: 400 })
  }

  const [positions, balanceCents, pool] = await Promise.all([
    getPositionsForCondition(user.id, conditionId),
    getWalletBalanceCents(user.id),
    getConditionPoolDetail(conditionId),
  ])

  return NextResponse.json({ positions, balanceCents, pool })
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Origem não autorizada.' }, { status: 403 })
  }

  const user = await UserRepository.getCurrentUser({ minimal: true })
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = (await request.json().catch(() => null)) as
    | { conditionId?: unknown; tokenId?: unknown; amount?: unknown }
    | null

  const conditionId = typeof body?.conditionId === 'string' ? body.conditionId.trim() : ''
  const tokenId = typeof body?.tokenId === 'string' ? body.tokenId.trim() : ''
  const amount = typeof body?.amount === 'number' ? body.amount : Number(body?.amount)

  if (!conditionId || !tokenId || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: 'Dados da aposta inválidos.' }, { status: 400 })
  }

  const amountCents = Math.round(amount * 100)
  if (amountCents > MAX_BET_CENTS) {
    return NextResponse.json({ error: 'Valor acima do limite por aposta.' }, { status: 400 })
  }

  const result = await placeBet({
    userId: user.id,
    conditionId,
    tokenId,
    amountCents,
  })

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }

  // Cada aposta muda a fatia de cada opção, então as páginas em cache
  // (evento e listagens) precisam ser revalidadas para não mostrar odds antigas.
  revalidateTag(cacheTags.eventsList, { expire: 0 })
  if (result.eventSlug) {
    revalidateTag(cacheTags.event(result.eventSlug), { expire: 0 })
  }

  const [positions, balanceCents, pool] = await Promise.all([
    getPositionsForCondition(user.id, conditionId),
    getWalletBalanceCents(user.id),
    getConditionPoolDetail(conditionId),
  ])

  return NextResponse.json({ betId: result.betId, positions, balanceCents, pool })
}
