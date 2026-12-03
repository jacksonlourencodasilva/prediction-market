import { and, desc, eq, sql } from 'drizzle-orm'

import type { ArcadeGame } from '@/lib/arcade/games'

import { maxPayoutCents } from '@/lib/arcade/games'
import { arcade_rounds } from '@/lib/db/schema/arcade/tables'
import { wallet_transactions } from '@/lib/db/schema/betting/tables'
import { db } from '@/lib/drizzle'

export interface ArcadeRound {
  id: string
  bet_cents: number
  max_payout_cents: number
  status: string
  created_at: Date
}

function toCents(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function formatBrl(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export async function getOpenArcadeRound(userId: string | null, gameSlug: string): Promise<ArcadeRound | null> {
  if (!userId) {
    return null
  }

  const [row] = await db
    .select({
      id: arcade_rounds.id,
      bet_cents: arcade_rounds.bet_cents,
      max_payout_cents: arcade_rounds.max_payout_cents,
      status: arcade_rounds.status,
      created_at: arcade_rounds.created_at,
    })
    .from(arcade_rounds)
    .where(
      and(
        eq(arcade_rounds.user_id, userId),
        eq(arcade_rounds.game_slug, gameSlug),
        eq(arcade_rounds.status, 'open'),
      ),
    )
    .orderBy(desc(arcade_rounds.created_at))
    .limit(1)

  return row ?? null
}

export async function getOpenArcadeRoundById(roundId: string, gameSlug?: string): Promise<ArcadeRound | null> {
  if (!roundId) {
    return null
  }

  const conditions = [eq(arcade_rounds.id, roundId), eq(arcade_rounds.status, 'open')]
  if (gameSlug) {
    conditions.push(eq(arcade_rounds.game_slug, gameSlug))
  }

  const [row] = await db
    .select({
      id: arcade_rounds.id,
      bet_cents: arcade_rounds.bet_cents,
      max_payout_cents: arcade_rounds.max_payout_cents,
      status: arcade_rounds.status,
      created_at: arcade_rounds.created_at,
    })
    .from(arcade_rounds)
    .where(and(...conditions))
    .limit(1)

  return row ?? null
}

export type OpenArcadeRoundResult = { ok: true; roundId: string } | { ok: false; error: string }

/**
 * Abre a rodada e debita a aposta.
 *
 * A rodada é a fonte de verdade do valor apostado: o motor do jogo roda no
 * navegador e não pode informar quanto foi apostado. Aposta igual à de uma
 * rodada já aberta continua a mesma rodada (duplo clique não cobra duas vezes);
 * aposta diferente encerra a anterior como perdida, como no projeto original —
 * fechar a aba no meio da partida não deixaria a aposta pendurada para sempre.
 */
export async function openArcadeRound({
  userId,
  game,
  betCents,
}: {
  userId: string | null
  game: ArcadeGame
  betCents: number
}): Promise<OpenArcadeRoundResult> {
  if (!Number.isFinite(betCents) || betCents <= 0) {
    return { ok: false, error: 'Informe um valor de aposta válido.' }
  }

  if (betCents < game.minBetCents || betCents > game.maxBetCents) {
    return {
      ok: false,
      error: `A aposta deve ficar entre R$ ${formatBrl(game.minBetCents)} e R$ ${formatBrl(game.maxBetCents)}.`,
    }
  }

  const isDemo = !userId

  try {
    return await db.transaction(async (tx) => {
      if (!isDemo) {
        // Serializa a abertura de rodada do mesmo usuário.
        await tx.execute(sql`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`)
      }

      const [open] = await tx
        .select({ id: arcade_rounds.id, bet_cents: arcade_rounds.bet_cents })
        .from(arcade_rounds)
        .where(
          and(
            isDemo ? sql`${arcade_rounds.user_id} IS NULL` : eq(arcade_rounds.user_id, userId as string),
            eq(arcade_rounds.game_slug, game.slug),
            eq(arcade_rounds.status, 'open'),
          ),
        )
        .orderBy(desc(arcade_rounds.created_at))
        .limit(1)
        .for('update')

      if (open && open.bet_cents === betCents) {
        return { ok: true as const, roundId: open.id }
      }

      if (open) {
        await tx
          .update(arcade_rounds)
          .set({ status: 'lost', payout_cents: 0, settled_at: new Date() })
          .where(and(eq(arcade_rounds.id, open.id), eq(arcade_rounds.status, 'open')))
      }

      if (!isDemo) {
        const [balanceRow] = await tx
          .select({ balance_cents: sql<string>`COALESCE(SUM(${wallet_transactions.amount_cents}), 0)` })
          .from(wallet_transactions)
          .where(eq(wallet_transactions.user_id, userId as string))

        if (toCents(balanceRow?.balance_cents) < betCents) {
          return { ok: false as const, error: 'Saldo insuficiente para essa aposta.' }
        }
      }

      const [round] = await tx
        .insert(arcade_rounds)
        .values({
          user_id: isDemo ? null : (userId as string),
          game_slug: game.slug,
          bet_cents: betCents,
          max_payout_cents: maxPayoutCents(game, betCents),
          status: 'open',
        })
        .returning({ id: arcade_rounds.id })

      if (!round) {
        throw new Error('Failed to create arcade round')
      }

      if (!isDemo) {
        await tx.insert(wallet_transactions).values({
          user_id: userId as string,
          amount_cents: -betCents,
          kind: 'arcade_bet',
          reference: round.id,
          description: `Aposta em ${game.name}`,
        })
      }

      return { ok: true as const, roundId: round.id }
    })
  } catch (error) {
    console.error('Failed to open arcade round.', error)
    return { ok: false, error: 'Não foi possível iniciar a partida. Tente novamente.' }
  }
}

export type SettleArcadeRoundResult =
  | { ok: true; payoutCents: number; balanceCents: number }
  | { ok: false; status: number; error: string }

/**
 * Liquida a rodada aberta como ganho ou perda.
 *
 * O valor reivindicado pelo motor é cortado no teto gravado na rodada, e a
 * saída de `open` é condicional: clique repetido ou requisição paralela não
 * paga duas vezes.
 */
export async function settleArcadeRound({
  userId,
  roundId,
  gameSlug,
  claimedCents,
  won,
}: {
  userId: string | null
  roundId?: string | null
  gameSlug: string
  claimedCents: number
  won: boolean
}): Promise<SettleArcadeRoundResult> {
  const isDemo = !userId

  try {
    return await db.transaction(async (tx) => {
      const conditions = [
        eq(arcade_rounds.game_slug, gameSlug),
        eq(arcade_rounds.status, 'open'),
      ]
      if (roundId) {
        conditions.push(eq(arcade_rounds.id, roundId))
      } else if (isDemo) {
        conditions.push(sql`${arcade_rounds.user_id} IS NULL`)
      } else {
        conditions.push(eq(arcade_rounds.user_id, userId as string))
      }

      const [open] = await tx
        .select({ id: arcade_rounds.id, max_payout_cents: arcade_rounds.max_payout_cents, user_id: arcade_rounds.user_id })
        .from(arcade_rounds)
        .where(and(...conditions))
        .orderBy(desc(arcade_rounds.created_at))
        .limit(1)
        .for('update')

      if (!open) {
        return { ok: false as const, status: 409, error: 'Nenhuma rodada em andamento.' }
      }

      const roundIsDemo = !open.user_id
      const payoutCents = won ? Math.max(0, Math.min(claimedCents, open.max_payout_cents)) : 0

      const settled = await tx
        .update(arcade_rounds)
        .set({ status: won ? 'won' : 'lost', payout_cents: payoutCents, settled_at: new Date() })
        .where(and(eq(arcade_rounds.id, open.id), eq(arcade_rounds.status, 'open')))
        .returning({ id: arcade_rounds.id })

      if (settled.length === 0) {
        return { ok: false as const, status: 409, error: 'Rodada já liquidada.' }
      }

      if (payoutCents > 0 && !roundIsDemo) {
        await tx.insert(wallet_transactions).values({
          user_id: open.user_id as string,
          amount_cents: payoutCents,
          kind: 'arcade_win',
          reference: open.id,
          description: `Prêmio em ${gameSlug}`,
        })
      }

      let balanceCents = 0
      if (!roundIsDemo && open.user_id) {
        const [balanceRow] = await tx
          .select({ balance_cents: sql<string>`COALESCE(SUM(${wallet_transactions.amount_cents}), 0)` })
          .from(wallet_transactions)
          .where(eq(wallet_transactions.user_id, open.user_id))
        balanceCents = toCents(balanceRow?.balance_cents)
      }

      return { ok: true as const, payoutCents, balanceCents }
    })
  } catch (error) {
    console.error('Failed to settle arcade round.', error)
    return { ok: false, status: 500, error: 'Não foi possível encerrar a partida.' }
  }
}
