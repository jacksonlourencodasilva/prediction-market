import type { Metadata } from 'next'

import Image from 'next/image'
import { connection } from 'next/server'

import { Link } from '@/i18n/navigation'
import { ARCADE_GAMES } from '@/lib/arcade/games'
import { PGSOFT_GAMES, pgsoftCoverPath } from '@/lib/arcade/pgsoft/catalog'
import { UserRepository } from '@/lib/db/queries/user'
import { formatBrlFromCents as formatBrl } from '@/lib/formatters'
import { getWalletBalanceCents } from '@/lib/parimutuel'

export const metadata: Metadata = {
  title: 'Jogos',
}

export const instant = false

export default async function ArcadeHomePage() {
  await connection()

  const user = await UserRepository.getCurrentUser({ minimal: true })
  const balanceCents = user ? await getWalletBalanceCents(user.id) : null

  return (
    <div className="container grid gap-4 py-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-2xl font-bold">Jogos</h1>
          <p className="text-sm text-muted-foreground">
            Jogos da casa. Escolha o valor da aposta, jogue e encerre a partida quando bater a meta.
          </p>
        </div>
        {balanceCents === null ? (
          <span className="text-sm text-muted-foreground">Entre para jogar com o saldo da carteira.</span>
        ) : (
          <span className="text-sm">
            Saldo: <strong className="text-yes">{formatBrl(balanceCents)}</strong>
          </span>
        )}
      </div>

      <div className="grid gap-3 grid-cols-3">
        {ARCADE_GAMES.map((game) => (
          <Link
            key={game.slug}
            href={`/jogos/${game.slug}`}
            className="group relative overflow-hidden rounded-xl border transition-colors hover:border-foreground/20"
          >
            <div
              className="aspect-[2/3] bg-cover bg-center"
              style={{ backgroundImage: `url(${game.cover})` }}
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-3">
              <div className="flex items-end justify-between gap-2">
                <span className="text-sm font-semibold text-white drop-shadow">{game.name}</span>
                <span className="rounded-full border border-white/30 bg-black/30 px-2 py-0.5 text-xs text-white">
                  {game.metaMultiplier}x
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
        <div className="grid gap-1">
          <h2 className="text-lg font-semibold">Slots PG Soft</h2>
          <p className="text-sm text-muted-foreground">{PGSOFT_GAMES.length} jogos com demo oficial.</p>
        </div>
        <Link className="text-sm font-medium text-muted-foreground hover:text-foreground hover:underline" href="/jogos/pgsoft">
          Ver todos
        </Link>
      </div>

      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
        {PGSOFT_GAMES.slice(0, 12).map((game) => (
          <Link key={game.slug} className="group grid gap-1.5" href={`/jogos/pgsoft/${game.slug}`}>
            <div className="relative aspect-square overflow-hidden rounded-lg border bg-muted transition-colors group-hover:border-foreground/25">
              <Image
                alt={game.name}
                className="object-cover"
                fill
                sizes="(max-width: 640px) 25vw, 16vw"
                src={pgsoftCoverPath(game)}
              />
            </div>
            <span className="truncate text-xs text-muted-foreground">{game.name}</span>
          </Link>
        ))}
      </div>
    </div>
  )
}
