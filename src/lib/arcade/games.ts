/**
 * Catálogo dos jogos arcade da casa.
 *
 * Sai do `jogos.json` do pacote original (que era lido do banco `game_exclusives`
 * no projeto Laravel). Aqui é constante porque não existe painel de jogos: os
 * limites e multiplicadores mudam junto com o código, e o servidor sempre
 * confere a aposta contra estes valores.
 *
 * Todos os motores estão em `public/ability/<slug>/` e são servidos em
 * `/ability/<slug>/index.html`. O caminho `/ability` não é opcional: `angry`,
 * `candy` e `jetpack` têm `/ability/arcade/<slug>/...` gravado dentro do bundle
 * compilado.
 */
export interface ArcadeGame {
  slug: string
  name: string
  tagline: string
  minBetCents: number
  maxBetCents: number
  /** Multiplicador que o jogador precisa alcançar para poder encerrar. */
  metaMultiplier: number
  /** Teto de pagamento por rodada, sobre o valor apostado. */
  maxWinMultiplier: number
  /** Quanto vale cada ponto do jogo, em reais. */
  coinRate: number
  playerSpeed: number
  params: Record<string, number | string>
  cover: string
  icon: string
}

function assets(slug: string, coverExtension: string, iconExtension: string) {
  return {
    cover: `/assets/arcade/${slug}/banner.${coverExtension}`,
    icon: `/assets/arcade/${slug}/icon.${iconExtension}`,
  }
}

export const ARCADE_GAMES: ArcadeGame[] = [
  {
    slug: 'angry',
    name: 'Angry Cash',
    tagline: 'Arremesse, exploda e derrube tudo até o chefe.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 4,
    maxWinMultiplier: 12,
    coinRate: 0.05,
    playerSpeed: 1,
    params: { game_difficulty: 1 },
    ...assets('angry', 'png', 'png'),
  },
  {
    slug: 'blockwin',
    name: 'Block Win',
    tagline: 'Encaixe as peças sem travar o tabuleiro.',
    minBetCents: 500,
    maxBetCents: 10_000,
    metaMultiplier: 5,
    maxWinMultiplier: 20,
    coinRate: 0.01,
    playerSpeed: 1,
    params: { difficulty: 'extremo', easy_start_moves: 4, score_multiplier: 5 },
    ...assets('blockwin', 'png', 'png'),
  },
  {
    slug: 'candy',
    name: 'Candy Cash',
    tagline: 'Combine doces contra o relógio.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 6,
    maxWinMultiplier: 18,
    coinRate: 0.01,
    playerSpeed: 1,
    params: { timer: 110 },
    ...assets('candy', 'webp', 'webp'),
  },
  {
    slug: 'damas',
    name: 'Damas',
    tagline: 'Xadrez de tabuleiro pequeno contra a máquina.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 2,
    maxWinMultiplier: 8,
    coinRate: 0,
    playerSpeed: 1,
    params: { difficulty: 'medio', draw_refund: 0.5 },
    ...assets('damas', 'png', 'png'),
  },
  {
    slug: 'dino',
    name: 'DinoWin',
    tagline: 'Corra o mais longe que conseguir.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 100,
    maxWinMultiplier: 300,
    coinRate: 0.01,
    playerSpeed: 15,
    params: {},
    ...assets('dino', 'png', 'png'),
  },
  {
    slug: 'fruit',
    name: 'Fruit Ninja',
    tagline: 'Corte as frutas sem acertar a bomba.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 50,
    maxWinMultiplier: 150,
    coinRate: 0.01,
    playerSpeed: 1,
    params: { fruit_rate: 6, drop_duration: 1000 },
    ...assets('fruit', 'webp', 'webp'),
  },
  {
    slug: 'helix',
    name: 'Helix Jump',
    tagline: 'Desça a torre girando sem tocar no vermelho.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 2,
    maxWinMultiplier: 6,
    coinRate: 0.01,
    playerSpeed: 1,
    params: { gravity: 0.0085, base_earn: 0.1, open_percent: 0.18, danger_percent: 0.2, speed_increase: 0.0004 },
    ...assets('helix', 'png', 'png'),
  },
  {
    slug: 'jetpack',
    name: 'Jetpack Cash',
    tagline: 'Voe o máximo possível desviando dos mísseis.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 4,
    maxWinMultiplier: 12,
    coinRate: 0.01,
    playerSpeed: 800,
    params: { missile_speed: 1800 },
    ...assets('jetpack', 'png', 'png'),
  },
  {
    slug: 'pacman',
    name: 'Pacman Cash',
    tagline: 'Coma todos os pontos antes dos fantasmas.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 10,
    maxWinMultiplier: 30,
    coinRate: 0.01,
    playerSpeed: 1,
    params: { lives: 0, ghost_points: 0.1 },
    ...assets('pacman', 'jpg', 'webp'),
  },
  {
    slug: 'palavras',
    name: 'Caça-Palavras',
    tagline: 'Ache as palavras escondidas na grade.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 5,
    maxWinMultiplier: 10,
    coinRate: 0,
    playerSpeed: 1,
    params: { difficulty: 'dificil', match_minutes: '2', hint_cost_seconds: '30' },
    ...assets('palavras', 'png', 'png'),
  },
  {
    slug: 'sub',
    name: 'Subway Money',
    tagline: 'Fuja do inspetor correndo pelos trilhos.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 1,
    maxWinMultiplier: 3,
    coinRate: 0.5,
    playerSpeed: 8,
    params: {},
    ...assets('sub', 'png', 'png'),
  },
  {
    slug: 'velha',
    name: 'Jogo da Velha',
    tagline: 'Três em linha contra a máquina.',
    minBetCents: 100,
    maxBetCents: 10_000,
    metaMultiplier: 2,
    maxWinMultiplier: 5,
    coinRate: 0,
    playerSpeed: 1,
    params: { difficulty: 'medio', draw_refund: '0.5' },
    ...assets('velha', 'png', 'png'),
  },
]

const gamesBySlug = new Map(ARCADE_GAMES.map((game) => [game.slug, game]))

export function getArcadeGame(slug: string): ArcadeGame | null {
  return gamesBySlug.get(slug) ?? null
}

/**
 * Configuração publicada para o motor do jogo, no mesmo formato do projeto
 * original (`coin_rate`, `meta_multiplier`, `player_speed`) mais os parâmetros
 * próprios de cada jogo (difficulty, timer, gravity...).
 */
export function arcadeSettings(game: ArcadeGame) {
  return {
    coin_rate: game.coinRate,
    meta_multiplier: game.metaMultiplier,
    player_speed: game.playerSpeed,
    coin_multiplier: game.coinRate,
    ...game.params,
  }
}

export function maxPayoutCents(game: ArcadeGame, betCents: number) {
  return Math.floor(betCents * game.maxWinMultiplier)
}

/** O motor fala em reais; a carteira do site fala em centavos. */
export function centsFromEngineAmount(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) : 0
}
