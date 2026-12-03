import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

import { arcadeSettings, getArcadeGame } from '@/lib/arcade/games'
import { getOpenArcadeRound, getOpenArcadeRoundById } from '@/lib/arcade/rounds'
import { UserRepository } from '@/lib/db/queries/user'

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const game = getArcadeGame(slug)

  if (!game) {
    return NextResponse.json({ error: 'Jogo não encontrado' }, { status: 404 })
  }

  const user = await UserRepository.getCurrentUser({ minimal: true })

  let round = null as Awaited<ReturnType<typeof getOpenArcadeRound>>
  if (user) {
    round = await getOpenArcadeRound(user.id, slug)
  } else {
    const cookieStore = await cookies()
    const demoRoundId = cookieStore.get('arcade_demo_round')?.value
    if (!demoRoundId) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }
    round = await getOpenArcadeRoundById(demoRoundId, slug)
  }

  if (!round) {
    return NextResponse.json(
      { error: 'Nenhuma rodada em andamento', play_url: `/jogos/${slug}` },
      { status: 409 },
    )
  }

  const bet = round.bet_cents / 100

  return NextResponse.json(
    {
      bet,
      meta: bet * game.metaMultiplier,
      max_payout: round.max_payout_cents / 100,
      settings: arcadeSettings(game),
      round_id: round.id,
      // Formato lido pelos motores vindos do projeto retro.
      last_balance: { amount: bet },
      fake: 0,
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
