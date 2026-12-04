import {
  ensureRuntimeContext,
  fetchRuntimeDocument,
  resolveRuntimeContext,
  runtimeCookie,
  runtimeCookieIds,
} from '@/lib/arcade/pgsoft/runtime'

const LANGUAGES: Record<string, string> = {
  pt: 'pt',
  'pt-BR': 'pt',
  en: 'en',
  'en-US': 'en',
  es: 'es',
  'es-ES': 'es',
}

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  const pgid = path[0]

  if (!pgid || !/^\d+$/.test(pgid) || path.length !== 2 || path[1] !== 'index.html') {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
  }

  const requested = new URL(request.url).searchParams.get('l') ?? 'pt'
  const language = LANGUAGES[requested] ?? 'pt'

  // A autoridade pública (host:porta) vira o `ao` da sessão: o jogo chama a
  // API na nossa origem, inclusive de dentro de workers.
  const authority = request.headers.get('host') ?? new URL(request.url).host
  const current = resolveRuntimeContext(runtimeCookieIds(request), authority, pgid)

  try {
    const runtime = await ensureRuntimeContext(pgid, language, authority, current?.id)
    // O caminho público é `/<pgid>/index.html` (reescrito pelo next.config).
    const html = await fetchRuntimeDocument(runtime, `/${pgid}/index.html`)

    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Set-Cookie': runtimeCookie(runtime.id),
      },
    })
  } catch (error) {
    console.error('PG Soft runtime document failed', {
      pgid,
      reason: error instanceof Error ? error.message : 'unknown',
    })

    return new Response('Jogo indisponível.', {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  }
}
