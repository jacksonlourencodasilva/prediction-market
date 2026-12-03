import { sql } from 'drizzle-orm'
import { bigint, char, index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

import { users } from '../auth/tables'
import { conditions } from '../events/tables'

export const market_bets = pgTable(
  'market_bets',
  {
    id: char({ length: 26 })
      .primaryKey()
      .default(sql`generate_ulid()`),
    condition_id: text()
      .notNull()
      .references(() => conditions.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    token_id: text().notNull(),
    outcome_index: integer().notNull(),
    user_id: text()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    amount_cents: bigint({ mode: 'number' }).notNull(),
    payout_cents: bigint({ mode: 'number' }),
    settled_at: timestamp({ withTimezone: true }),
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    conditionIdIdx: index('idx_market_bets_condition_id').on(table.condition_id),
    userIdIdx: index('idx_market_bets_user_id').on(table.user_id),
  }),
)

export const wallet_transactions = pgTable(
  'wallet_transactions',
  {
    id: char({ length: 26 })
      .primaryKey()
      .default(sql`generate_ulid()`),
    user_id: text()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    amount_cents: bigint({ mode: 'number' }).notNull(),
    kind: text().notNull(),
    reference: text(),
    description: text(),
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userIdIdx: index('idx_wallet_transactions_user_id').on(table.user_id),
    kindIdx: index('idx_wallet_transactions_kind').on(table.kind),
  }),
)

export const wallet_pix_charges = pgTable(
  'wallet_pix_charges',
  {
    id: char({ length: 26 })
      .primaryKey()
      .default(sql`generate_ulid()`),
    user_id: text()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
    amount_cents: bigint({ mode: 'number' }).notNull(),
    status: text().notNull().default('pending'),
    copy_paste: text(),
    created_at: timestamp({ withTimezone: true }).notNull().defaultNow(),
    confirmed_at: timestamp({ withTimezone: true }),
  },
  (table) => ({
    userIdIdx: index('idx_wallet_pix_charges_user_id').on(table.user_id),
    statusIdx: index('idx_wallet_pix_charges_status').on(table.status),
  }),
)
