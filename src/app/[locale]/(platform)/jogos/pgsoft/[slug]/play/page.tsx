import { connection } from 'next/server'

import { Link } from '@/i18n/navigation'
import { getPgsoftGame } from '@/lib/arcade/pgsoft/catalog'

/**
 * Slot PG Soft no runtime local.
 *
 * O documento oficial é servido por `/<pgid>/index.html` no nosso domínio; as chamadas `web-api`/`game-api` passam pelo proxy
 * `/web-api/**` e `/game-api/**`, que reescreve o saldo com o valor da
 * carteira Kuest.
 */
export const instant = false

const LANGUAGES: Record<string, string> = {
  pt: 'pt-BR',
  en: 'en-US',
  es: 'es-ES',
}

export default async function PgsoftPlayPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  await connection()

  const { locale, slug } = await params
  const game = getPgsoftGame(slug)

  if (!game || !game.launchable) {
    return (
      <div className="container grid max-w-md gap-4 py-10">
        <Link className="text-sm text-muted-foreground hover:underline" href="/jogos/pgsoft">
          ← Slots PG Soft
        </Link>
        <p className="text-sm">Jogo indisponível.</p>
      </div>
    )
  }

  const language = LANGUAGES[locale] ?? 'pt-BR'

  return (
    <div className="fixed inset-0 z-50 bg-background">
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2">
        <Link
          className="pointer-events-auto rounded-lg bg-black/70 px-3 py-2 text-xs font-semibold text-white hover:bg-black/85"
          href={`/jogos/pgsoft/${slug}`}
        >
          ← Sair
        </Link>
        <span className="pointer-events-auto rounded-lg bg-black/70 px-3 py-2 text-xs font-semibold text-white">
          Demo · {game.name}
        </span>
      </div>

      <iframe
        allow="autoplay; fullscreen; gamepad; clipboard-write"
        allowFullScreen
        className="size-full border-0"
        src={`/${game.pgid}/index.html?l=${language}`}
        title={game.name}
      />
    </div>
  )
}
