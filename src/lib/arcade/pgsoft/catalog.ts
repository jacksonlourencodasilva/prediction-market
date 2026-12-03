import catalog from './games.generated.json'

/**
 * Catálogo PG Soft (PocketGames) da casa.
 *
 * O arquivo é gerado por `bun scripts/sync-pgsoft-catalog.ts` a partir do
 * catálogo oficial e segue as mesmas regras de validação do motor do OneQ:
 * só capas do host oficial e só jogos com documento `index.html` no host de
 * demo são considerados "lançáveis".
 *
 * O launch em si fica em `./launch.ts`: a demo abre no documento oficial de
 * trial, sem credencial de operador.
 */
export interface PgsoftGame {
  /** ID do site da PG Soft (catálogo `gid`); não é o caminho do documento. */
  gid: number
  /** ID público do jogo; é o caminho do documento de demo (`/98/index.html`). */
  pgid: string
  slug: string
  name: string
  cover: string
  launchable: boolean
  isNew: boolean
  tags: number[]
}

export const PGSOFT_GAMES = catalog as PgsoftGame[]

const gamesBySlug = new Map(PGSOFT_GAMES.map((game) => [game.slug, game]))

export function getPgsoftGame(slug: string): PgsoftGame | null {
  return gamesBySlug.get(slug) ?? null
}

/** Capa servida pelo próprio site (proxy em `/api/pgsoft/cover/[slug]`). */
export function pgsoftCoverPath(game: PgsoftGame) {
  return `/api/pgsoft/cover/${game.slug}`
}
