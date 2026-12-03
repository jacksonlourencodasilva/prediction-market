import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

import { getArcadeGame } from '@/lib/arcade/games'
import { settleArcadeRound } from '@/lib/arcade/rounds'
import { UserRepository } from '@/lib/db/queries/user'
import { isSameOriginRequest } from '@/lib/same-origin'

/**
 * Encerra a rodada como perda. A aposta já foi debitada na abertura; aqui só
 * fecha a rodada, pelo mesmo motivo do projeto original: rodada que fica aberta
 * seria retomada na próxima aposta de mesmo valor, sem novo débito.
 */
async function settle(request: Request, slug: string) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Origem não autorizada.' }, { status: 403 })
  }

  if (!getArcadeGame(slug)) {
    return NextResponse.json({ error: 'Jogo não encontrado' }, { status: 404 })
  }

  const user = await UserRepository.getCurrentUser({ minimal: true })

  let userId: string | null = user?.id ?? null
  let roundId: string | null = null
  if (!userId) {
    const cookieStore = await cookies()
    roundId = cookieStore.get('arcade_demo_round')?.value ?? null
    if (!roundId) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }
  }

  const result = await settleArcadeRound({
    userId,
    roundId,
    gameSlug: slug,
    claimedCents: 0,
    won: false,
  })

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }

  return NextResponse.json(
    { ok: true, payout: 0, balance: result.balanceCents / 100 },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return settle(request, slug)
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return settle(request, slug)
}
