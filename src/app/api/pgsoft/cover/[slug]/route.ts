import { NextResponse } from 'next/server'

import { getPgsoftGame } from '@/lib/arcade/pgsoft/catalog'

/**
 * Entrega a capa oficial do jogo pelo próprio domínio.
 *
 * A URL vem do catálogo gerado (host `public.pg-demo.com` já validado no
 * import); nada de destino é aceito pela query, então a rota não vira proxy
 * aberto.
 */
const ASSET_HOST = 'public.pg-demo.com'
const CACHE_SECONDS = 86_400

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const game = getPgsoftGame(slug)

  if (!game) {
    return new NextResponse('Not found', { status: 404 })
  }

  const source = new URL(game.cover)
  if (source.protocol !== 'https:' || source.hostname.toLowerCase() !== ASSET_HOST) {
    return new NextResponse('Not found', { status: 404 })
  }

  let upstream: Response
  try {
    upstream = await fetch(source, { signal: AbortSignal.timeout(10_000) })
  } catch {
    return new NextResponse('Bad gateway', { status: 502 })
  }

  if (!upstream.ok || !upstream.body) {
    return new NextResponse('Not found', { status: 404 })
  }

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': upstream.headers.get('content-type') ?? 'image/png',
      'Cache-Control': `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS * 7}, stale-while-revalidate=86400`,
    },
  })
}
