import {
  ensureRuntimeContext,
  getRuntimeContext,
  proxyPgsoftAsset,
  resolveRuntimeContext,
  runtimeCookie,
  runtimeCookieIds,
} from '@/lib/arcade/pgsoft/runtime'

function notFound() {
  return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } })
}

/** PGID quando o próprio asset vive na pasta do jogo (`/<pgid>/assets/...`). */
function pathPgid(path: string[]) {
  return /^\d+$/.test(path[0] ?? '') && path[0] !== '0' ? path[0] : null
}

/** PGID pelo `Referer` do documento (`http://host/<pgid>/index.html`). */
function refererPgid(request: Request) {
  const match = /\/(\d{1,10})\/index\.html/.exec(request.headers.get('referer') ?? '')

  return match ? match[1] : null
}

/** Reemite o cookie quando o runtime atendeu com um id vencido ou ausente. */
function withRuntimeCookie(response: Response, runtime: Awaited<ReturnType<typeof ensureRuntimeContext>>) {
  const headers = new Headers(response.headers)
  headers.append('Set-Cookie', runtimeCookie(runtime))

  return new Response(response.body, { status: response.status, headers })
}

async function handle(request: Request, params: Promise<{ path: string[] }>) {
  const { path } = await params
  if (path.length === 0 || path.some((segment) => segment === '' || segment === '..')) {
    return notFound()
  }

  const authority = request.headers.get('host') ?? new URL(request.url).host
  const ids = runtimeCookieIds(request)
  const pgid = pathPgid(path) ?? refererPgid(request)

  // Cookie vencido (processo reiniciado, contexto expirado) ou ausente (o
  // service worker do jogo busca sem credenciais): usa o runtime vivo da mesma
  // origem e, sem nenhum, recria a sessão pelo PGID do caminho/`Referer`.
  let runtime = resolveRuntimeContext(ids, authority, pgid ?? undefined)

  if (!runtime && pgid) {
    try {
      runtime = await ensureRuntimeContext(pgid, 'pt', authority)
    } catch (error) {
      console.error('PG Soft runtime asset lost its session', {
        pgid,
        reason: error instanceof Error ? error.message : 'unknown',
      })

      return new Response('Jogo indisponível.', {
        status: 502,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      })
    }
  }

  if (!runtime) {
    return notFound()
  }

  const asset = await proxyPgsoftAsset(request, path.join('/'), runtime)

  const hasCookie = ids.some((value) => getRuntimeContext(value)?.id === runtime.id)
  return hasCookie ? asset : withRuntimeCookie(asset, runtime)
}

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return handle(request, context.params)
}

export async function HEAD(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return handle(request, context.params)
}
