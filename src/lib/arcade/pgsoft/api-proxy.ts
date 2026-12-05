/**
 * Proxy das chamadas de runtime da PG Soft (`/web-api/**`, `/game-api/**`).
 *
 * Porte de `PgSoftRuntimeTransport::request` do motor: repassa método, corpo e
 * cabeçalhos para a API do provedor e, quando a resposta é JSON, reescreve os
 * campos de saldo com o valor da carteira.
 */
import { UserRepository } from '@/lib/db/queries/user'

import { currentBalanceCents, resolveRuntimeContext, rewriteBalancePayload, runtimeCookieIds } from './runtime'

const PATH_PATTERN = /^(?:web-api|game-api)\/[A-Za-z0-9._/-]+$|^what-is-my-ip$/
// Atraso aplicado às respostas proxied, para evitar a corrida de timing do
// motor da PG Soft (GameWallet/Get chegando cedo demais vs. assets). O valor
// pode ser ajustado por endpoint via env PGSOFT_PROXY_DELAY_MS (default 2000).
const PROXY_DELAY_MS = Number(process.env.PGSOFT_PROXY_DELAY_MS ?? 20000)
const MAX_BODY_BYTES = 1_048_576
const FORWARDED_HEADERS = ['accept', 'accept-language', 'content-type', 'authorization']

/** Cabeçalho do jogo (sessão, assinatura `__hv`, idioma) repassado ao provedor. */
function forwardedHeaders(request: Request) {
  const headers: Record<string, string> = {}
  for (const [name, value] of request.headers) {
    if (FORWARDED_HEADERS.includes(name) || name.startsWith('x-')) {
      headers[name] = value
    }
  }

  return headers
}

function errorResponse(message: string, status: number) {
  return Response.json({ code: -1, status: false, message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function proxyPgsoftRequest(request: Request, path: string) {
  if (!PATH_PATTERN.test(path) || path.includes('..') || path.includes('//')) {
    return errorResponse('PocketGames runtime path is invalid.', 400)
  }

  const authority = request.headers.get('host') ?? new URL(request.url).host
  const context = resolveRuntimeContext(runtimeCookieIds(request), authority)
  if (!context) {
    return errorResponse('PocketGames runtime session is unavailable.', 502)
  }

  const search = new URL(request.url).search
  const headers: Record<string, string> = {
    ...forwardedHeaders(request),
    Accept: request.headers.get('accept') ?? 'application/json, text/plain, */*',
    'User-Agent': request.headers.get('user-agent') ?? 'Kuest-PocketGames-PGSoft/1.0',
    Origin: `https://${context.documentHost}`,
    Referer: `https://${context.documentHost}/${context.pgid}/index.html`,
  }

  let body: ArrayBuffer | undefined
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    body = await request.arrayBuffer()
    if (body.byteLength > MAX_BODY_BYTES) {
      return errorResponse('PocketGames runtime body is too large.', 413)
    }
  }

  let upstream: Response
  try {
    upstream = await fetch(`https://${context.apiHost}/${path}${search}`, {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
    })
  } catch {
    return errorResponse('PocketGames runtime API is unavailable.', 502)
  }

  const contentType = upstream.headers.get('content-type') ?? 'application/octet-stream'
  const buffer = await upstream.arrayBuffer()

  const delay = PROXY_DELAY_MS
  if (delay > 0) {
    await new Promise((resolve) => setTimeout(resolve, delay))
  }

  if (contentType.includes('application/json')) {
    try {
      const payload = JSON.parse(new TextDecoder().decode(buffer))
      const user = await UserRepository.getCurrentUser({ minimal: true })
      const balanceCents = await currentBalanceCents(user?.id ?? null)
      if (rewriteBalancePayload(path, payload, balanceCents)) {
        return Response.json(payload, {
          status: upstream.status,
          headers: {
            'Cache-Control': 'no-store, private',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Credentials': 'true',
          },
        })
      }
    } catch {
      // Resposta não é JSON válido: segue como veio do provedor.
    }
  }

  return new Response(buffer, {
    status: upstream.status,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store, private',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Credentials': 'true',
    },
  })
}
