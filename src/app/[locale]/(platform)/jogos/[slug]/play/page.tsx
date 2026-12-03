import type { Route } from 'next'

import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { connection } from 'next/server'

import { Link } from '@/i18n/navigation'
import { getArcadeGame } from '@/lib/arcade/games'
import { localePath } from '@/lib/arcade/paths'
import { getOpenArcadeRound, getOpenArcadeRoundById } from '@/lib/arcade/rounds'
import { UserRepository } from '@/lib/db/queries/user'
import { formatBrlFromCents as formatBrl } from '@/lib/formatters'

/**
 * Partida em andamento.
 *
 * A URL não carrega o valor apostado: o motor lê a rodada aberta pelo endpoint
 * `info`, e recarregar a página não abre nem cobra uma segunda rodada.
 */
export const instant = false

export default async function ArcadePlayPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  await connection()

  const { locale, slug } = await params
  const game = getArcadeGame(slug)

  if (!game) {
    notFound()
  }

  const back = localePath(locale, `/jogos/${slug}`)
  const user = await UserRepository.getCurrentUser({ minimal: true })

  let round = null as Awaited<ReturnType<typeof getOpenArcadeRound>>
  if (user) {
    round = await getOpenArcadeRound(user.id, slug)
  } else {
    const cookieStore = await cookies()
    const demoRoundId = cookieStore.get('arcade_demo_round')?.value
    if (demoRoundId) {
      round = await getOpenArcadeRoundById(demoRoundId, slug)
    }
  }

  if (!round) {
    redirect(back as Route)
  }

  const screenName = user ? String(user.name ?? '').split('@')[0].split(' ')[0] || 'Você' : 'Demo'
  const query = new URLSearchParams({
    slug,
    token: round.id,
    velo: String(game.playerSpeed),
    // Vazio: a ponte monta `/ability/arcade/<slug>/...` no mesmo domínio.
    baseurl: '',
    aposta: (round.bet_cents / 100).toFixed(2),
    // Não usamos CSRF por token: a sessão vai por cookie e a liquidação exige
    // a mesma origem. O parâmetro fica porque o motor compilado o envia.
    csrf: '',
    back,
    v: '1',
    avatar: '',
    nome: screenName,
  })

  return (
    <div className="fixed inset-0 z-50 bg-background">
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2">
        <Link
          className="pointer-events-auto rounded-lg bg-black/70 px-3 py-2 text-xs font-semibold text-white hover:bg-black/85"
          href={`/jogos/${slug}`}
        >
          ← Sair
        </Link>
        <span className="pointer-events-auto rounded-lg bg-black/70 px-3 py-2 text-xs font-semibold text-white">
          {user
            ? `Aposta ${formatBrl(round.bet_cents)} · Teto ${formatBrl(round.max_payout_cents)}`
            : `Demo · até ${formatBrl(round.max_payout_cents)}`}
        </span>
      </div>

      <iframe
        allow="autoplay; fullscreen; gamepad"
        allowFullScreen
        className="size-full border-0"
        src={`/ability/${slug}/index.html?${query.toString()}`}
        title={game.name}
      />
    </div>
  )
}
