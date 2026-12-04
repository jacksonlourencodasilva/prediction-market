/**
 * Launch da demo PG Soft (PocketGames) sem credencial de operador.
 *
 * Porte de `PgSoftTransport`, `PgSoftSmartLauncherParser` e `FreeDemoLaunch`
 * do motor do OneQ:
 *
 * 1. `POST GetTrialLaunchURLHTML` devolve um launcher com um payload
 *    MessagePack em base64 (rotas, hosts de recurso e de API).
 * 2. O documento oficial (`m.<host>/<pgid>/index.html?ot=...`) só inicia a
 *    sessão quando recebe `ao` (host da API), `or` (host dos assets) e as
 *    assinaturas `__hv`/`__sv` — sem isso a PG Soft responde `G1002`.
 * 3. Os hosts viajam ofuscados: um deslocamento de César de 1 a 25 prefixado
 *    em dois dígitos, com `.` virando `=`.
 */

const LAUNCHER_ENDPOINT = 'https://public-api.pg-demo.com/web-api/operator-proxy/v2/Game/GetTrialLaunchURLHTML'
const USER_AGENT = 'Kuest-PocketGames-PGSoft/1.0'
const MAX_HTML_BYTES = 1_200_000
const MAX_PAYLOAD_BYTES = 524_288
const MAX_ROUTES = 50

interface LauncherResource {
  host: string
  weight: number
  hashVerification: string | null
  serverVerification: string | null
}

interface LauncherRoute {
  launchUrl: string
  weight: number
  resource: LauncherResource | null
  apiHost: string | null
}

function decodeMessagePack(buffer: Buffer, start = 0): { value: unknown; offset: number } {
  let offset = start
  const head = buffer[offset++]

  if (head <= 0x7f) {
    return { value: head, offset }
  }
  if (head >= 0xe0) {
    return { value: head - 0x100, offset }
  }
  if ((head & 0xf0) === 0x80) {
    const map: Record<string, unknown> = {}
    for (let index = 0; index < (head & 0x0f); index++) {
      const key = decodeMessagePack(buffer, offset)
      const value = decodeMessagePack(buffer, key.offset)
      map[String(key.value)] = value.value
      offset = value.offset
    }

    return { value: map, offset }
  }
  if ((head & 0xf0) === 0x90) {
    const list: unknown[] = []
    for (let index = 0; index < (head & 0x0f); index++) {
      const value = decodeMessagePack(buffer, offset)
      list.push(value.value)
      offset = value.offset
    }

    return { value: list, offset }
  }
  if ((head & 0xe0) === 0xa0) {
    const length = head & 0x1f

    return { value: buffer.subarray(offset, offset + length).toString('utf8'), offset: offset + length }
  }

  switch (head) {
    case 0xc0:
      return { value: null, offset }
    case 0xc2:
      return { value: false, offset }
    case 0xc3:
      return { value: true, offset }
    case 0xca:
      return { value: buffer.readFloatBE(offset), offset: offset + 4 }
    case 0xcb:
      return { value: buffer.readDoubleBE(offset), offset: offset + 8 }
    case 0xcc:
      return { value: buffer.readUInt8(offset), offset: offset + 1 }
    case 0xcd:
      return { value: buffer.readUInt16BE(offset), offset: offset + 2 }
    case 0xce:
      return { value: buffer.readUInt32BE(offset), offset: offset + 4 }
    case 0xcf:
      return { value: Number(buffer.readBigUInt64BE(offset)), offset: offset + 8 }
    case 0xd0:
      return { value: buffer.readInt8(offset), offset: offset + 1 }
    case 0xd1:
      return { value: buffer.readInt16BE(offset), offset: offset + 2 }
    case 0xd2:
      return { value: buffer.readInt32BE(offset), offset: offset + 4 }
    case 0xd9: {
      const length = buffer.readUInt8(offset)
      return { value: buffer.subarray(offset + 1, offset + 1 + length).toString('utf8'), offset: offset + 1 + length }
    }
    case 0xda: {
      const length = buffer.readUInt16BE(offset)
      return { value: buffer.subarray(offset + 2, offset + 2 + length).toString('utf8'), offset: offset + 2 + length }
    }
    case 0xdb: {
      const length = buffer.readUInt32BE(offset)
      return { value: buffer.subarray(offset + 4, offset + 4 + length).toString('utf8'), offset: offset + 4 + length }
    }
    case 0xc4: {
      const length = buffer.readUInt8(offset)
      return { value: buffer.subarray(offset + 1, offset + 1 + length), offset: offset + 1 + length }
    }
    case 0xc5: {
      const length = buffer.readUInt16BE(offset)
      return { value: buffer.subarray(offset + 2, offset + 2 + length), offset: offset + 2 + length }
    }
    case 0xdc:
    case 0xdd: {
      const length = head === 0xdc ? buffer.readUInt16BE(offset) : buffer.readUInt32BE(offset)
      offset += head === 0xdc ? 2 : 4
      const list: unknown[] = []
      for (let index = 0; index < length; index++) {
        const value = decodeMessagePack(buffer, offset)
        list.push(value.value)
        offset = value.offset
      }

      return { value: list, offset }
    }
    case 0xde:
    case 0xdf: {
      const length = head === 0xde ? buffer.readUInt16BE(offset) : buffer.readUInt32BE(offset)
      offset += head === 0xde ? 2 : 4
      const map: Record<string, unknown> = {}
      for (let index = 0; index < length; index++) {
        const key = decodeMessagePack(buffer, offset)
        const value = decodeMessagePack(buffer, key.offset)
        map[String(key.value)] = value.value
        offset = value.offset
      }

      return { value: map, offset }
    }
    default:
      throw new Error(`MessagePack: byte não suportado 0x${head.toString(16)}`)
  }
}

function validHost(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const host = value.trim().toLowerCase()
  if (!host.includes('.') || !/^[a-z0-9.-]+$/.test(host)) {
    return null
  }

  return host
}

function launchUrl(value: unknown, pgid: string) {
  if (typeof value !== 'string' || value.length > 8192) {
    return null
  }
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash) {
    return null
  }
  if (parsed.pathname !== `/${pgid}/index.html` || !parsed.searchParams.get('ot')) {
    return null
  }

  return { url: parsed, host: parsed.hostname.toLowerCase() }
}

function candidateFromRoute(raw: unknown, pgid: string): LauncherRoute | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const route = raw as Record<string, unknown>
  const launch = launchUrl(route.u, pgid)
  const weight = typeof route.w === 'number' && Number.isFinite(route.w) && route.w > 0 ? route.w : null
  if (!launch || weight === null) {
    return null
  }

  let resource: LauncherResource | null = null
  const resources = Array.isArray(route.rd) ? route.rd : []
  for (const entry of resources) {
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const value = entry as Record<string, unknown>
    const host = validHost(value.v)
    const resourceWeight = typeof value.w === 'number' && value.w > 0 ? value.w : 0
    if (!host || resourceWeight === 0) {
      continue
    }
    resource = {
      host,
      weight: resourceWeight,
      hashVerification: typeof value.hv === 'string' && value.hv !== '' ? value.hv : null,
      serverVerification: typeof value.us === 'string' && value.us !== '' ? value.us : null,
    }
    break
  }

  let apiHost: string | null = null
  const apis = Array.isArray(route.ad) ? route.ad : []
  for (const entry of apis) {
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const host = validHost((entry as Record<string, unknown>).v)
    if (host) {
      apiHost = host
      break
    }
  }

  return { launchUrl: launch.url.toString(), weight, resource, apiHost }
}

function parseLauncher(html: string, pgid: string): LauncherRoute[] {
  const encoded = [...html.matchAll(/["']([A-Za-z0-9+/]{80,}={0,2})["']/g)].map((match) => match[1])
  let payload: Record<string, unknown> | null = null

  for (const value of encoded) {
    if (value.length > 700_000) {
      continue
    }
    const binary = Buffer.from(value, 'base64')
    if (binary.length > MAX_PAYLOAD_BYTES) {
      continue
    }
    try {
      const decoded = decodeMessagePack(binary).value
      if (decoded && typeof decoded === 'object' && Array.isArray((decoded as { f?: unknown }).f)) {
        payload = decoded as Record<string, unknown>
        break
      }
    } catch {
      continue
    }
  }

  if (!payload) {
    throw new Error('Launcher da PG Soft sem payload utilizável.')
  }

  const routes = (payload.f as unknown[])
    .map((route) => candidateFromRoute(route, pgid))
    .filter((route): route is LauncherRoute => route !== null)

  if (routes.length === 0) {
    throw new Error('Launcher da PG Soft sem rota de demo utilizável.')
  }
  if (routes.length > MAX_ROUTES) {
    throw new Error('Launcher da PG Soft com rotas demais.')
  }

  return routes
}

/** Host ofuscado no mesmo esquema do motor (`shift` + César, `.` → `=`). */
function encodeAuthority(host: string) {
  const shift = 1 + Math.floor(Math.random() * 25)
  let encoded = ''
  for (const character of host) {
    if (character === '.') {
      encoded += '='
      continue
    }
    const code = character.charCodeAt(0)
    encoded += code >= 97 && code <= 122
      ? String.fromCharCode(((code - 97 + shift) % 26) + 97)
      : character
  }

  return `${String(shift).padStart(2, '0')}${encoded}`
}

function withRuntimeParams(route: LauncherRoute, apiAuthority?: string) {
  const url = new URL(route.launchUrl)
  const authority = apiAuthority ?? route.apiHost
  if (authority) {
    url.searchParams.set('ao', encodeAuthority(authority))
  }
  if (route.resource) {
    url.searchParams.set('or', encodeAuthority(route.resource.host))
    if (route.resource.hashVerification) {
      url.searchParams.set('__hv', route.resource.hashVerification)
    }
    if (route.resource.serverVerification) {
      url.searchParams.set('__sv', route.resource.serverVerification)
    }
  }

  return url.toString()
}

export interface PgsoftDemoRoute {
  /** Documento de trial completo (com `ot`, `ao`, `or`, `__hv`, `__sv`). */
  url: string
  /** Host do documento (rota oficial que responde o HTML). */
  documentHost: string
  /** Host da API da PG Soft: é para lá que o runtime faz proxy. */
  apiHost: string
  /** Host dos assets (scripts, imagens, áudio) do jogo. */
  resourceHost: string
  /** Query da sessão de trial, reaproveitada pelo documento servido localmente. */
  query: string
}

/**
 * Resolve a rota de demo já com os parâmetros de runtime.
 * Cada chamada cria uma sessão de trial nova; a URL expira, então não cacheie.
 */
export async function resolvePgsoftDemoRoute(
  pgid: string,
  language: string,
  { apiAuthority }: { apiAuthority?: string } = {},
): Promise<PgsoftDemoRoute> {
  if (!/^\d+$/.test(pgid) || pgid === '0') {
    throw new Error('PGID inválido.')
  }
  if (!/^[a-z]{2,3}(?:[-_][A-Z]{2,4})?$/.test(language)) {
    throw new Error('Idioma inválido.')
  }

  const response = await fetch(LAUNCHER_ENDPOINT, {
    method: 'POST',
    headers: {
      Accept: 'application/json, text/plain, */*',
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': USER_AGENT,
    },
    body: new URLSearchParams({ gi: pgid, lang: language }),
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
  })

  if (!response.ok) {
    throw new Error(`Launcher da PG Soft respondeu HTTP ${response.status}.`)
  }

  const html = await response.text()
  if (html === '' || html.length > MAX_HTML_BYTES || html.trimStart().startsWith('{')) {
    throw new Error('Launcher da PG Soft recusou a requisição.')
  }

  const routes = parseLauncher(html, pgid)
  const route = [...routes].sort((left, right) => right.weight - left.weight)[0]
  const url = withRuntimeParams(route, apiAuthority)

  const parsed = new URL(url)

  return {
    url,
    documentHost: parsed.hostname.toLowerCase(),
    apiHost: route.apiHost ?? parsed.hostname.toLowerCase(),
    resourceHost: route.resource?.host ?? parsed.hostname.toLowerCase(),
    query: parsed.search.replace(/^\?/, ''),
  }
}
