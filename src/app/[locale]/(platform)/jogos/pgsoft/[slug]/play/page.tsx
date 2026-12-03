import { connection } from 'next/server'

import { Link } from '@/i18n/navigation'
import { getPgsoftGame } from '@/lib/arcade/pgsoft/catalog'
import { resolvePgsoftDemoUrl } from '@/lib/arcade/pgsoft/launch'

/**
 * Slot PG Soft rodando no documento oficial de trial.
 *
 * A URL é resolvida a cada abertura (`GetTrialLaunchURLHTML`) porque a sessão
 * de demo nasce ali e expira: nada de cachear o documento.
 */
export const instant = false

const LANGUAGES: Record<string, string> = {
  pt: 'pt',
  en: 'en',
  es: 'es',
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

  let launchUrl: string | null = null
  try {
    launchUrl = await resolvePgsoftDemoUrl(game.pgid, LANGUAGES[locale] ?? 'pt')
  } catch (error) {
    console.error('PG Soft demo launch failed', {
      slug,
      reason: error instanceof Error ? error.message : 'unknown',
    })
  }

  if (!launchUrl) {
    return (
      <div className="container grid max-w-md gap-4 py-10">
        <Link className="text-sm text-muted-foreground hover:underline" href={`/jogos/pgsoft/${slug}`}>
          ← {game.name}
        </Link>
        <h1 className="text-xl font-bold">Demo indisponível agora</h1>
        <p className="text-sm text-muted-foreground">
          A PG Soft não liberou a sessão de trial deste jogo. Tente novamente em alguns instantes.
        </p>
      </div>
    )
  }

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
        src={launchUrl}
        title={game.name}
      />
    </div>
  )
}
