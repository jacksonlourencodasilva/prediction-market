import { sql } from 'drizzle-orm'
import { bigint, char, index, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

import { users } from '../auth/tables'

/**
 * Uma linha por rodada de jogo arcade.
 *
 * O jogo roda no navegador e não é confiável: o valor apostado fica gravado
 * aqui no momento do débito e o prêmio é cortado no teto da rodada. A
 * liquidação só acontece uma vez porque a saída de `open` é condicional.
 */
export const arcade_rounds = pgTable(
  'arcade_rounds',
  {
    id: char({ length: 26 })
      .primaryKey()
      .default(sql`generate_ulid()`),
    user_id: text().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    game_slug: text().notNull(),
    bet_cents: bigint({ mode: 'number' }).notNull(),
    max_payout_cents: bigint({ mode: 'number' }).notNull(),
    payout_cents: bigint({ mode: 'number' }).notNull().default(0),
    status: text().notNull().default('open'),
    settled_at: timestamp({ withTimezone: true }),
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userGameIdx: index('idx_arcade_rounds_user_game').on(table.user_id, table.game_slug),
    statusIdx: index('idx_arcade_rounds_status').on(table.status),
    // Uma rodada aberta por jogo e usuário: quem aposta de novo liquida a
    // anterior antes de abrir a próxima, então o índice nunca conflita.
    openRoundIdx: uniqueIndex('idx_arcade_rounds_open_unique')
      .on(table.user_id, table.game_slug)
      .where(sql`${table.status} = 'open'`),
  }),
)
