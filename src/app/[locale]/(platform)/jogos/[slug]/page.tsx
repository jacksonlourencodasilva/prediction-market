import type { Metadata } from 'next'

import { notFound } from 'next/navigation'
import { connection } from 'next/server'

import { cookies } from 'next/headers'
import { startArcadeRoundAction } from '@/app/[locale]/(platform)/jogos/_actions/arcade'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Link } from '@/i18n/navigation'
import { getArcadeGame } from '@/lib/arcade/games'
import { localePath } from '@/lib/arcade/paths'
import { getOpenArcadeRound, getOpenArcadeRoundById } from '@/lib/arcade/rounds'
import { UserRepository } from '@/lib/db/queries/user'
import { formatBrlFromCents as formatBrl } from '@/lib/formatters'
import { getWalletBalanceCents } from '@/lib/parimutuel'

export const instant = false

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const game = getArcadeGame(slug)

  return { title: game?.name ?? 'Jogos' }
}

export default async function ArcadeGamePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; slug: string }>
  searchParams: Promise<{ erro?: string; win_amount?: string }>
}) {
  await connection()

  const { locale, slug } = await params
  const { erro, win_amount } = await searchParams
  const game = getArcadeGame(slug)

  if (!game) {
    notFound()
  }

  const user = await UserRepository.getCurrentUser({ minimal: true })

  let balanceCents = 0
  let openRound = null as Awaited<ReturnType<typeof getOpenArcadeRound>>
  if (user) {
    balanceCents = await getWalletBalanceCents(user.id)
    openRound = await getOpenArcadeRound(user.id, slug)
  } else {
    // Em modo demonstração não há "partida aberta" persistente para continuar:
    // cada visita começa uma nova aposta (a rodada anterior, se houver, é
    // encerrada como perdida ao abrir uma nova).
  }

  const suggestedBet = openRound ? openRound.bet_cents : game.minBetCents
  const winAmount = Number(win_amount)
  const hasWinAmount = win_amount !== undefined && Number.isFinite(winAmount)

  return (
    <div className="container grid max-w-3xl gap-5 py-6">
      <div className="grid gap-2">
        <Link className="text-sm text-muted-foreground hover:underline" href="/jogos">
          ← Todos os jogos
        </Link>
        <h1 className="text-2xl font-bold">{game.name}</h1>
        <p className="text-sm text-muted-foreground">{game.tagline}</p>
      </div>

      <div
        className="aspect-video rounded-xl border bg-cover bg-center"
        style={{ backgroundImage: `url(${game.cover})` }}
      />

      {user && hasWinAmount && (
        <div className="rounded-xl border border-dashed p-3 text-sm">
          {winAmount > 0 ? (
            <span>
              Partida encerrada com <strong className="text-yes">{formatBrl(Math.round(winAmount * 100))}</strong> de
              prêmio.
            </span>
          ) : (
            <span>Partida encerrada sem prêmio.</span>
          )}
        </div>
      )}

      {erro && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {erro}
        </div>
      )}

      {!user ? (
        <div className="grid gap-3 rounded-xl border bg-card p-5">
          {hasWinAmount && (
            <p className="text-sm">
              {winAmount > 0 ? (
                <>
                  Você poderia ter ganho{' '}
                  <strong className="text-yes">{formatBrl(Math.round(winAmount * 100))}</strong>.
                </>
              ) : (
                'Sem prêmio nessa rodada.'
              )}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button nativeButton={false} render={<Link href="/login" />}>
              {hasWinAmount ? 'Jogar com dinheiro real' : 'Jogar'}
            </Button>

            <form action={startArcadeRoundAction}>
              <input type="hidden" name="slug" value={game.slug} />
              <input type="hidden" name="locale" value={locale} />
              <Button type="submit" variant="outline">
                Demo
              </Button>
            </form>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              Saldo: <strong className="text-yes">{formatBrl(balanceCents)}</strong>
            </span>
            <span className="text-muted-foreground">
              Meta {game.metaMultiplier}x · Teto {game.maxWinMultiplier}x
            </span>
          </div>

          {openRound ? (
            <div className="grid gap-2 rounded-lg border border-dashed p-3 text-sm">
              <span>
                Você tem uma partida aberta com aposta de <strong>{formatBrl(openRound.bet_cents)}</strong>.
              </span>
              <Button nativeButton={false} render={<Link href={localePath(locale, `/jogos/${slug}/play`)} />} className="w-fit">
                Continuar partida
              </Button>
            </div>
          ) : null}

          <form action={startArcadeRoundAction} className="grid gap-3">
            <input type="hidden" name="slug" value={game.slug} />
            <input type="hidden" name="locale" value={locale} />

            <div className="grid gap-1">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="aposta">
                Valor da aposta (R$ {formatBrl(game.minBetCents)} a R$ {formatBrl(game.maxBetCents)})
              </label>
              <Input
                id="aposta"
                name="amount"
                type="number"
                step="0.01"
                min={(game.minBetCents / 100).toFixed(2)}
                max={(game.maxBetCents / 100).toFixed(2)}
                defaultValue={(suggestedBet / 100).toFixed(2)}
                required
                className="w-40"
              />
            </div>

            <Button type="submit" className="w-fit">
              Jogar
            </Button>
          </form>
        </div>
      )}
    </div>
  )
}
