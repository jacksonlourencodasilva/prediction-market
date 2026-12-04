/**
 * Runtime local da demo PG Soft (PocketGames) com reescrita de saldo.
 *
 * Porte de `PocketGamesSessions` + `PgSoftRuntimeTransport` +
 * `PocketGamesBalanceRewriter` do motor do OneQ:
 *
 * - o documento oficial é buscado no servidor e servido no nosso domínio, com
 *   a autoridade da API (`ao`) apontada para o nosso host — assim o jogo, mesmo
 *   de dentro de um worker, chama `/web-api/**` na nossa origem;
 * - as chamadas `/web-api/**` e `/game-api/**` são repassadas para a API da
 *   PG Soft e as respostas `GameInfo/Get` e `Spin` têm os campos de saldo
 *   (`bl`, `ls.si.bl`, `blb`, `blab`) reescritos com o saldo da carteira.
 *
 * O saldo exibido é o da carteira Kuest (usuário logado) ou um saldo de demo
 * para visitantes. O resultado da rodada continua vindo da PG Soft; este
 * módulo não movimenta dinheiro.
 */
import { randomUUID } from 'node:crypto'

import { getWalletBalanceCents } from '@/lib/parimutuel'

import { rewriteBalancePayload } from './balance'
import { resolvePgsoftDemoRoute } from './launch'

export const RUNTIME_COOKIE = 'pgsoft_runtime'
const CONTEXT_TTL_MS = 60 * 60 * 1000
const MAX_DOCUMENT_BYTES = 2_000_000
const GUEST_BALANCE_CENTS = 100_000

interface RuntimeContext {
  id: string
  pgid: string
  language: string
  documentHost: string
  apiHost: string
  resourceHost: string
  /** Autoridade pública do app (host:porta) usada como `ao` da sessão. */
  publicAuthority: string
  /** Documento de trial já com `ao` apontando para nós. */
  documentUrl: string
  query: string
  expiresAt: number
}

const globalStore = globalThis as typeof globalThis & { __pgsoftRuntimeContexts?: Map<string, RuntimeContext> }
const contexts = (globalStore.__pgsoftRuntimeContexts ??= new Map<string, RuntimeContext>())

function purgeExpired() {
  const now = Date.now()
  for (const [id, context] of contexts) {
    if (context.expiresAt <= now) {
      contexts.delete(id)
    }
  }
}

/** Codifica o contexto no próprio cookie (base64url), para que o runtime sobreviva a processos serverless (Vercel) sem estado em memória. */
function encodeContext(context: RuntimeContext) {
  return Buffer.from(JSON.stringify(context)).toString('base64url')
}

function decodeContext(value: string): RuntimeContext | null {
  try {
    const json = Buffer.from(value, 'base64url').toString('utf8')
    const parsed = JSON.parse(json) as RuntimeContext
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      typeof parsed.pgid === 'string' &&
      typeof parsed.publicAuthority === 'string' &&
      typeof parsed.expiresAt === 'number'
    ) {
      return parsed
    }

    return null
  } catch {
    return null
  }
}

export function getRuntimeContext(id: string | undefined) {
  if (!id) {
    return null
  }

  const decoded = decodeContext(id)
  if (decoded) {
    if (decoded.expiresAt <= Date.now()) {
      return null
    }

    return decoded
  }

  // Fallback para ids antigos (UUID) armazenados apenas em memória.
  const context = contexts.get(id)
  if (!context || context.expiresAt <= Date.now()) {
    contexts.delete(id)
    return null
  }

  return context
}

/** Ids de runtime presentes nos cookies da requisição (pode haver mais de um). */
export function runtimeCookieIds(request: Request) {
  const header = request.headers.get('cookie')
  if (!header) {
    return []
  }

  const prefix = `${RUNTIME_COOKIE}=`

  return header
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix))
    .map((part) => part.slice(prefix.length))
}

/** `Set-Cookie` do runtime (httpOnly, 1h, path raiz para os assets do jogo). O valor é o contexto codificado em base64url, para não depender de estado em memória. */
export function runtimeCookie(context: RuntimeContext) {
  return `${RUNTIME_COOKIE}=${encodeContext(context)}; Path=/; Max-Age=3600; HttpOnly; SameSite=Lax`
}

/**
 * Resolve o runtime da requisição.
 *
 * O cookie pode estar vencido, ausente (service worker do jogo, que busca sem
 * credenciais) ou apontar para um contexto que sumiu quando o processo
 * reiniciou. Nesses casos o runtime vivo mais recente da mesma origem atende a
 * requisição e o cookie é reemitido; antes o `loader/**` respondia 404 e o jogo
 * parava em `G1002` ("Launch Failed").
 */
export function resolveRuntimeContext(ids: string[], publicAuthority: string, pgid?: string) {
  for (const id of ids) {
    const context = getRuntimeContext(id)
    if (context && context.publicAuthority === publicAuthority && (!pgid || context.pgid === pgid)) {
      return context
    }
  }

  purgeExpired()
  let latest: RuntimeContext | null = null
  for (const context of contexts.values()) {
    if (context.publicAuthority !== publicAuthority) {
      continue
    }
    if (pgid && context.pgid !== pgid) {
      continue
    }
    if (!latest || context.expiresAt > latest.expiresAt) {
      latest = context
    }
  }

  return latest
}

/** Cria (ou reaproveita) a sessão de runtime de um jogo. */
export async function ensureRuntimeContext(
  pgid: string,
  language: string,
  publicAuthority: string,
  currentId?: string,
) {
  purgeExpired()
  const current = getRuntimeContext(currentId)
  if (current && current.pgid === pgid && current.publicAuthority === publicAuthority) {
    return current
  }

  const route = await resolvePgsoftDemoRoute(pgid, language, { apiAuthority: publicAuthority })
  const context: RuntimeContext = {
    id: randomUUID(),
    pgid,
    language,
    documentHost: route.documentHost,
    apiHost: route.apiHost,
    resourceHost: route.resourceHost,
    publicAuthority,
    documentUrl: route.url,
    query: route.query,
    expiresAt: Date.now() + CONTEXT_TTL_MS,
  }
  contexts.set(context.id, context)

  return context
}

/**
 * Interceptor injetado no documento.
 *
 * Mesmo papel do `localApiInterceptor` do motor: qualquer chamada para o host
 * de API da PG Soft passa a bater na nossa origem, para que o proxy reescreva
 * o saldo antes de a resposta chegar ao jogo.
 */
function apiInterceptor(apiHost: string, publicAuthority: string) {
  const authority = publicAuthority.toLowerCase()
  // O motor da PG Soft deriva o host da API prefixando `api.` ao domínio raiz
  // do documento (ex.: localhost -> api.localhost, 1q-mu.vercel.app -> api.vercel.app).
  // Adicionamos esse subdomínio à lista para que o interceptor o capture.
  const parts = authority.split('.')
  const root = parts.length >= 2 ? parts.slice(-2).join('.') : authority
  const apiSubdomain = `api.${root}`
  const hosts = JSON.stringify([apiHost.toLowerCase(), authority, apiSubdomain])

  return `(function(){const w=window,k="__kuestPgApiInterceptor";if(w[k]===1)return;Object.defineProperty(w,k,{value:1});
const H=${hosts},A=location.hostname.toLowerCase();
function map(v){try{const u=new URL(String(v),location.href);const h=u.hostname.toLowerCase();
if(H.indexOf(h)<0&&H.indexOf(u.host.toLowerCase())<0&&h!==A&&!h.endsWith("."+A))return null;
if(!/^\\/(?:web-api|game-api)\\//.test(u.pathname)&&u.pathname!=="/what-is-my-ip")return null;
u.protocol=location.protocol;u.host=location.host;return u.toString()}catch(e){return null}}
function safe(v){try{const m=map(v);if(m)return m}catch(e){}
try{return new URL(String(v),location.href).toString()}catch(e){return v}}
const xo=XMLHttpRequest.prototype.open,xw=function(m,v){return xo.call(this,m,safe(v),...Array.prototype.slice.call(arguments,2))};
try{Object.defineProperty(XMLHttpRequest.prototype,"open",{configurable:false,get:function(){return xw},set:function(){}})}catch(e){XMLHttpRequest.prototype.open=xw}
const ff=window.fetch.bind(window),fw=function(v){if(v instanceof Request){const n=safe(v.url);if(n!==v.url)v=new Request(n,v)}else{v=safe(v)}return ff(v,...Array.prototype.slice.call(arguments,1))};
try{Object.defineProperty(window,"fetch",{configurable:false,get:function(){return fw},set:function(){}})}catch(e){window.fetch=fw}})();`
}

/** Documento servido no nosso domínio, com bootstrap e interceptor injetados. */
export async function fetchRuntimeDocument(context: RuntimeContext, documentPath: string) {
  const response = await fetch(context.documentUrl, {
    headers: {
      Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36',
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  })

  if (!response.ok) {
    throw new Error(`Documento da PG Soft respondeu HTTP ${response.status}.`)
  }

  let html = await response.text()
  if (html === '' || html.length > MAX_DOCUMENT_BYTES) {
    throw new Error('Documento da PG Soft inválido.')
  }

  // A query da sessão só existe no fetch do servidor: o jogo precisa dela em
  // `location.search`, como no motor (bootstrap query + replaceState).
  const query = `?${context.query}`
  const bootstrap = `window.__pocketgamesBootstrapQuery=${JSON.stringify(query)};history.replaceState(null,"",${JSON.stringify(documentPath + query)}+location.hash);`
  html = html
    .replace('let T = location.search;', 'let T = window.__pocketgamesBootstrapQuery || location.search;')
    .replace('let queryString = window.location.search;', 'let queryString = window.__pocketgamesBootstrapQuery || window.location.search;')

  const injected = `${bootstrap}${apiInterceptor(context.apiHost, context.publicAuthority)}`
  let patched = false
  html = html.replace(/<script\b([^>]*)>(.*?)<\/script>/is, (match, attributes: string, body: string) => {
    if (patched || /\bsrc\s*=/i.test(attributes) || body.trim() === '') {
      return match
    }
    patched = true

    return `<script${attributes}>${injected}${body}</script>`
  })

  if (!patched) {
    html = html.replace('</head>', `<script>${injected}</script></head>`)
  }

  return html
}

/** Saldo exibido no jogo: carteira do usuário logado ou saldo de demo. */
export async function currentBalanceCents(userId: string | null) {
  if (!userId) {
    return GUEST_BALANCE_CENTS
  }

  return getWalletBalanceCents(userId)
}

/**
 * Proxy dos assets do jogo (`loader/**`, `shared/**`, `<pgid>/**`).
 *
 * O documento roda no nosso domínio, então os caminhos absolutos do jogo
 * (`/loader/...`) precisam existir aqui. `loader/` e `favicon/` vêm do host
 * do documento; o resto vem do host de recursos, como no motor.
 */
export async function proxyPgsoftAsset(request: Request, path: string, context: RuntimeContext) {
  if (path === '' || path.includes('..') || path.includes('//') || path.startsWith('/')) {
    return new Response('Not found', { status: 404 })
  }

  const method = request.method === 'HEAD' ? 'HEAD' : 'GET'
  const search = new URL(request.url).search
  // O service worker (`shared/service-worker/sw.js`) só existe no host do
  // documento, e não no host de recursos.
  const isWorkerScript = path.startsWith('shared/service-worker/')
  const routeAsset = path.startsWith('loader/') || path.startsWith('favicon/') || isWorkerScript
  const host = routeAsset ? context.documentHost : context.resourceHost
  const fallbackHost = host === context.documentHost ? context.resourceHost : context.documentHost

  const fetchFrom = (target: string) =>
    fetch(`https://${target}/${path}${search}`, {
      method,
      headers: {
        Accept: '*/*',
        'User-Agent': request.headers.get('user-agent') ?? 'Kuest-PocketGames/1.0',
        Referer: `https://${context.documentHost}/${context.pgid}/index.html`,
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
    })

  let upstream: Response
  try {
    upstream = await fetchFrom(host)
    if ((upstream.status === 403 || upstream.status === 404) && fallbackHost !== host) {
      const retry = await fetchFrom(fallbackHost)
      if (retry.ok) {
        upstream = retry
      }
    }
  } catch {
    return new Response('Bad gateway', { status: 502 })
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    return new Response('Not found', { status: 404 })
  }

  const contentType = upstream.headers.get('content-type') ?? 'application/octet-stream'
  const body = method === 'HEAD' ? null : await upstream.arrayBuffer()
  const cacheControl = upstream.headers.get('cache-control') ?? 'private, max-age=300'
  const headers: Record<string, string> = { 'Content-Type': contentType, 'Cache-Control': cacheControl }
  if (isWorkerScript) {
    headers['Service-Worker-Allowed'] = upstream.headers.get('service-worker-allowed') ?? '/'
  }

  return new Response(body, {
    status: upstream.status,
    headers,
  })
}

export { rewriteBalancePayload }
