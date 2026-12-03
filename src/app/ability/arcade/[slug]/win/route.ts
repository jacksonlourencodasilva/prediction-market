import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

import { centsFromEngineAmount, getArcadeGame } from '@/lib/arcade/games'
import { settleArcadeRound } from '@/lib/arcade/rounds'
import { UserRepository } from '@/lib/db/queries/user'
import { isSameOriginRequest } from '@/lib/same-origin'

/**
 * GET além de POST porque motores compilados (Construct, Phaser) liquidam a
 * rodada por query string e não podem ser reescritos. O valor enviado é uma
 * reivindicação: o teto da rodada é aplicado aqui e a liquidação acontece uma
 * vez só.
 */
async function settle(request: Request, slug: string) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Origem não autorizada.' }, { status: 403 })
  }

  const game = getArcadeGame(slug)
  if (!game) {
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

  const url = new URL(request.url)
  let rawClaim: unknown = url.searchParams.get('amount') ?? url.searchParams.get('ganho') ?? 0

  if (request.method === 'POST') {
    const body = await request.text().catch(() => '')
    try {
      const parsed = JSON.parse(body) as { amount?: unknown; ganho?: unknown }
      rawClaim = parsed.amount ?? parsed.ganho ?? rawClaim
    } catch {
      const form = new URLSearchParams(body)
      rawClaim = form.get('amount') ?? form.get('ganho') ?? rawClaim
    }
  }

  const result = await settleArcadeRound({
    userId,
    roundId,
    gameSlug: slug,
    claimedCents: centsFromEngineAmount(rawClaim),
    won: true,
  })

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }

  return NextResponse.json(
    { ok: true, payout: result.payoutCents / 100, balance: result.balanceCents / 100 },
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
