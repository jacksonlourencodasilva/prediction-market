import type { Metadata } from 'next'

import Image from 'next/image'

import { Link } from '@/i18n/navigation'
import { PGSOFT_GAMES, pgsoftCoverPath } from '@/lib/arcade/pgsoft/catalog'

export const metadata: Metadata = {
  title: 'Slots PG Soft',
}

export default function PgsoftCatalogPage() {
  return (
    <div className="container grid gap-4 py-4">
      <div className="grid gap-1">
        <Link className="text-sm text-muted-foreground hover:underline" href="/jogos">
          ← Todos os jogos
        </Link>
        <h1 className="text-2xl font-bold">Slots PG Soft</h1>
        <p className="text-sm text-muted-foreground">
          {PGSOFT_GAMES.length} jogos com demo oficial.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
        {PGSOFT_GAMES.map((game) => (
          <Link key={game.slug} className="group grid gap-1.5" href={`/jogos/pgsoft/${game.slug}`}>
            <div className="relative aspect-square overflow-hidden rounded-xl border bg-muted transition-colors group-hover:border-foreground/25">
              <Image
                alt={game.name}
                className="object-cover"
                fill
                sizes="(max-width: 640px) 33vw, (max-width: 768px) 25vw, 16vw"
                src={pgsoftCoverPath(game)}
              />
              {game.isNew && (
                <span className="absolute top-1.5 left-1.5 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                  Novo
                </span>
              )}
            </div>
            <span className="truncate text-xs font-medium">{game.name}</span>
          </Link>
        ))}
      </div>
    </div>
  )
}
