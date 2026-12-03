import type { Metadata } from 'next'

import Image from 'next/image'
import { notFound } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import { getPgsoftGame, pgsoftCoverPath } from '@/lib/arcade/pgsoft/catalog'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const game = getPgsoftGame(slug)

  return { title: game?.name ?? 'Slots PG Soft' }
}

export default async function PgsoftGamePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const game = getPgsoftGame(slug)

  if (!game) {
    notFound()
  }

  return (
    <div className="container grid max-w-3xl gap-5 py-6">
      <Link className="text-sm text-muted-foreground hover:underline" href="/jogos/pgsoft">
        ← Slots PG Soft
      </Link>

      <div className="grid gap-5 sm:grid-cols-[220px_1fr] sm:items-start">
        <div className="relative mx-auto aspect-square w-full max-w-[220px] overflow-hidden rounded-xl border bg-muted">
          <Image alt={game.name} className="object-cover" fill priority sizes="220px" src={pgsoftCoverPath(game)} />
        </div>

        <div className="grid gap-3">
          <div className="grid gap-1">
            <h1 className="text-2xl font-bold">{game.name}</h1>
            <p className="text-sm text-muted-foreground">PG Soft · Slot</p>
          </div>

          {game.launchable ? (
            <div className="flex flex-wrap gap-2">
              <Button nativeButton={false} render={<Link href={`/jogos/pgsoft/${game.slug}/play`} />}>
                Jogar demo
              </Button>
            </div>
          ) : null}

          <p className="text-xs text-muted-foreground">Demo oficial da PG Soft.</p>
        </div>
      </div>
    </div>
  )
}
