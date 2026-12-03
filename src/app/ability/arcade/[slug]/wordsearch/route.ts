import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

import { getArcadeGame } from '@/lib/arcade/games'
import { getOpenArcadeRound, getOpenArcadeRoundById } from '@/lib/arcade/rounds'
import { WORD_SEARCH_CATEGORIES } from '@/lib/arcade/word-search'
import { UserRepository } from '@/lib/db/queries/user'

/**
 * Temas e palavras do Caça-Palavras.
 *
 * Sai do servidor, não de um arquivo dentro do jogo. Exige rodada aberta pelo
 * mesmo motivo do `info`: a lista de palavras é o conteúdo da partida e não
 * deve ser servida de graça para quem não apostou.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  if (!getArcadeGame(slug)) {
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

  return NextResponse.json(
    { categories: WORD_SEARCH_CATEGORIES },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
