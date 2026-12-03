/**
 * Importa o catálogo oficial da PG Soft (PocketGames) para o Kuest.
 *
 * Porte de `app/CatalogImport/PgSoft/PgSoftCatalogSource.php` do projeto OneQ:
 * mesmas validações, mesma ordem de preferência de capa e mesma regra de
 * "launchable" (host oficial + `index.html`). O resultado vira um arquivo
 * gerado lido pelo site; nenhum dado do provedor é gravado em banco.
 *
 * Uso: bun scripts/sync-pgsoft-catalog.ts
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const CATALOG_URL = process.env.PGSOFT_CATALOG_URL ?? 'https://api.pgsoft.com/Game/GetDefaultAllGame/language/en-US'
const OUTPUT = join(process.cwd(), 'src/lib/arcade/pgsoft/games.generated.json')

/** Hosts oficiais de demo/redirecionamento aceitos pelo motor. */
const LAUNCH_HOSTS = new Set(['m.pg-redirect.com', 'm.pg-demo.com'])
/** Host oficial de assets (capas). */
const ASSET_HOST = 'public.pg-demo.com'
/** Ordem de preferência de capa usada pelo motor (kind 15 = quadrada). */
const COVER_KINDS = ['15', '3', '14', '19', '20', '6', '2', '1']

interface PgsoftGameRecord {
  gid: number
  pgid: string
  slug: string
  name: string
  cover: string
  launchable: boolean
  isNew: boolean
  tags: number[]
}

function fail(message: string): never {
  throw new Error(`Catálogo PG Soft inválido: ${message}`)
}

function parseUrl(value: string) {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

function digits(value: unknown, field: string): string {
  const text = typeof value === 'number' ? String(value) : value
  if (typeof text !== 'string' || text.length === 0 || !/^\d+$/.test(text) || text === '0') {
    fail(`campo ${field} inválido`)
  }

  return text
}

function text(value: unknown, field: string, pgid: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(`jogo ${pgid} sem ${field}`)
  }

  return value.trim()
}

function launchable(url: string) {
  const parsed = parseUrl(url)
  if (!parsed) {
    return false
  }

  return parsed.protocol === 'https:'
    && LAUNCH_HOSTS.has(parsed.hostname.toLowerCase())
    && !parsed.username
    && !parsed.password
    && !parsed.port
    && !parsed.hash
    && parsed.pathname.endsWith('/index.html')
}

function officialAsset(url: unknown) {
  if (typeof url !== 'string') {
    return false
  }
  const parsed = parseUrl(url)

  return !!parsed
    && parsed.protocol === 'https:'
    && parsed.hostname.toLowerCase() === ASSET_HOST
    && !parsed.username
    && !parsed.password
    && !parsed.port
    && !parsed.hash
    && parsed.pathname !== '/'
}

function coverFor(game: Record<string, unknown>, pgid: string) {
  const resources = (game.grl as { pgurl?: Record<string, unknown> } | undefined)?.pgurl
  if (!resources || typeof resources !== 'object') {
    fail(`jogo ${pgid} sem catálogo de recursos`)
  }

  for (const kind of COVER_KINDS) {
    const urls = resources[kind]
    if (!Array.isArray(urls)) {
      continue
    }
    const found = urls.find((url) => officialAsset(url))
    if (typeof found === 'string') {
      return found
    }
  }

  fail(`jogo ${pgid} sem capa oficial`)
}

function normalize(payload: unknown): PgsoftGameRecord[] {
  const games = (payload as { dt?: { dagl?: unknown } } | null)?.dt?.dagl
  if (!Array.isArray(games) || games.length === 0) {
    fail('payload sem a lista dt.dagl')
  }

  const records: PgsoftGameRecord[] = []
  const seen = new Set<string>()

  for (const raw of games) {
    if (!raw || typeof raw !== 'object') {
      fail('registro de jogo inválido')
    }
    const game = raw as Record<string, unknown>
    const pgid = digits(game.pgid, 'pgid')
    if (seen.has(pgid)) {
      fail(`pgid duplicado ${pgid}`)
    }
    seen.add(pgid)

    const gid = game.gid
    if (typeof gid !== 'number' || !Number.isInteger(gid) || gid < 1) {
      fail(`jogo ${pgid} com gid inválido`)
    }

    const slug = text(game.gc, 'slug', pgid)
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      fail(`jogo ${pgid} com slug inválido ("${slug}")`)
    }

    const tags = game.gtl
    if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'number' || !Number.isInteger(tag) || tag < 1)) {
      fail(`jogo ${pgid} com tags inválidas`)
    }

    const launchUrl = typeof game.glurl === 'string' ? game.glurl : ''

    records.push({
      gid,
      pgid,
      slug,
      name: text(game.gn, 'nome', pgid),
      cover: coverFor(game, pgid),
      launchable: launchable(launchUrl),
      isNew: game.isn === true,
      tags: tags as number[],
    })
  }

  // Novos primeiro, depois alfabético: a vitrine do site usa esta ordem.
  return records.sort((a, b) => Number(b.isNew) - Number(a.isNew) || a.name.localeCompare(b.name, 'pt-BR'))
}

async function main() {
  const response = await fetch(CATALOG_URL, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Kuest-PgSoftCatalog/1.0',
    },
    signal: AbortSignal.timeout(30_000),
  })

  if (!response.ok) {
    fail(`catálogo respondeu HTTP ${response.status}`)
  }

  const records = normalize(await response.json())
  await mkdir(dirname(OUTPUT), { recursive: true })
  await writeFile(OUTPUT, `${JSON.stringify(records, null, 2)}\n`, 'utf8')

  const launchableCount = records.filter((record) => record.launchable).length
  console.log(`PG Soft: ${records.length} jogos importados (${launchableCount} com demo oficial).`)
  console.log(`Arquivo: ${OUTPUT}`)
}

await main()
