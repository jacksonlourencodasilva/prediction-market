import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'

import { market_bets, wallet_transactions } from '@/lib/db/schema/betting/tables'
import { computeBetPayouts } from '@/lib/parimutuel-payouts'
import { conditions, events, markets, outcomes } from '@/lib/db/schema/events/tables'
import { db } from '@/lib/drizzle'

export interface ConditionPoolSummary {
  condition_id: string
  total_cents: number
  pool_by_token_id: Map<string, number>
  outcome_count: number
}

export interface ParimutuelPosition {
  token_id: string
  outcome_index: number
  outcome_text: string
  amount_cents: number
  payout_cents: number | null
}

function toCents(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

export function resolvePoolShare(poolCents: number, totalCents: number, outcomeCount: number) {
  if (totalCents > 0) {
    return Math.min(1, Math.max(0, poolCents / totalCents))
  }

  return outcomeCount > 0 ? 1 / outcomeCount : 0
}

export async function getConditionPools(conditionIds: string[]): Promise<Map<string, ConditionPoolSummary>> {
  const uniqueConditionIds = Array.from(new Set(conditionIds.filter(Boolean)))
  const summaryByConditionId = new Map<string, ConditionPoolSummary>()

  if (uniqueConditionIds.length === 0) {
    return summaryByConditionId
  }

  const [outcomeRows, poolRows] = await Promise.all([
    db
      .select({ condition_id: outcomes.condition_id, token_id: outcomes.token_id })
      .from(outcomes)
      .where(inArray(outcomes.condition_id, uniqueConditionIds)),
    db
      .select({
        condition_id: market_bets.condition_id,
        token_id: market_bets.token_id,
        pool_cents: sql<string>`COALESCE(SUM(${market_bets.amount_cents}), 0)`,
      })
      .from(market_bets)
      .where(inArray(market_bets.condition_id, uniqueConditionIds))
      .groupBy(market_bets.condition_id, market_bets.token_id),
  ])

  for (const conditionId of uniqueConditionIds) {
    summaryByConditionId.set(conditionId, {
      condition_id: conditionId,
      total_cents: 0,
      pool_by_token_id: new Map(),
      outcome_count: 0,
    })
  }

  for (const outcomeRow of outcomeRows) {
    const summary = summaryByConditionId.get(outcomeRow.condition_id)
    if (!summary) {
      continue
    }

    summary.outcome_count += 1
    summary.pool_by_token_id.set(outcomeRow.token_id, 0)
  }

  for (const poolRow of poolRows) {
    const summary = summaryByConditionId.get(poolRow.condition_id)
    if (!summary) {
      continue
    }

    const poolCents = toCents(poolRow.pool_cents)
    summary.pool_by_token_id.set(poolRow.token_id, poolCents)
    summary.total_cents += poolCents
  }

  return summaryByConditionId
}

export interface ConditionPoolDetail {
  total_cents: number
  outcomes: Array<{
    token_id: string
    outcome_index: number
    outcome_text: string
    pool_cents: number
    share: number
    is_winning_outcome: boolean
  }>
}

export async function getConditionPoolDetail(conditionId: string): Promise<ConditionPoolDetail> {
  const [outcomeRows, poolRows] = await Promise.all([
    db
      .select({
        token_id: outcomes.token_id,
        outcome_index: outcomes.outcome_index,
        outcome_text: outcomes.outcome_text,
        is_winning_outcome: outcomes.is_winning_outcome,
      })
      .from(outcomes)
      .where(eq(outcomes.condition_id, conditionId)),
    db
      .select({ token_id: market_bets.token_id, pool_cents: sql<string>`SUM(${market_bets.amount_cents})` })
      .from(market_bets)
      .where(eq(market_bets.condition_id, conditionId))
      .groupBy(market_bets.token_id),
  ])

  const poolByTokenId = new Map(poolRows.map((row) => [row.token_id, toCents(row.pool_cents)]))
  const totalCents = poolRows.reduce((sum, row) => sum + toCents(row.pool_cents), 0)
  const sortedOutcomes = outcomeRows.slice().sort((left, right) => Number(left.outcome_index) - Number(right.outcome_index))

  return {
    total_cents: totalCents,
    outcomes: sortedOutcomes.map((outcome) => {
      const poolCents = poolByTokenId.get(outcome.token_id) ?? 0

      return {
        token_id: outcome.token_id,
        outcome_index: Number(outcome.outcome_index),
        outcome_text: outcome.outcome_text,
        pool_cents: poolCents,
        share: resolvePoolShare(poolCents, totalCents, sortedOutcomes.length),
        is_winning_outcome: Boolean(outcome.is_winning_outcome),
      }
    }),
  }
}

async function getConditionIdByTokenIds(tokenIds: string[]) {
  const uniqueTokenIds = Array.from(new Set(tokenIds.filter(Boolean)))
  if (uniqueTokenIds.length === 0) {
    return new Map<string, string>()
  }

  const rows = await db
    .select({ token_id: outcomes.token_id, condition_id: outcomes.condition_id })
    .from(outcomes)
    .where(inArray(outcomes.token_id, uniqueTokenIds))

  return new Map(rows.map((row) => [row.token_id, row.condition_id]))
}

/**
 * Preço de cada opção no modelo parimutuel: a fatia do pooled total apostado
 * naquela opção. É a única fonte de preço do site (não existe order book).
 */
export async function getParimutuelPricesByTokenId(tokenIds: string[]) {
  const conditionIdByTokenId = await getConditionIdByTokenIds(tokenIds)
  const pools = await getConditionPools(Array.from(new Set(conditionIdByTokenId.values())))
  const prices = new Map<string, number>()

  for (const [tokenId, conditionId] of conditionIdByTokenId) {
    const summary = pools.get(conditionId)
    if (!summary) {
      continue
    }

    const poolCents = summary.pool_by_token_id.get(tokenId) ?? 0
    prices.set(tokenId, resolvePoolShare(poolCents, summary.total_cents, summary.outcome_count))
  }

  return prices
}

export async function getWalletBalanceCents(userId: string) {
  if (!userId) {
    return 0
  }

  const [row] = await db
    .select({ balance_cents: sql<string>`COALESCE(SUM(${wallet_transactions.amount_cents}), 0)` })
    .from(wallet_transactions)
    .where(eq(wallet_transactions.user_id, userId))

  return toCents(row?.balance_cents)
}

export async function getWalletBalancesByUserIds(userIds: string[]) {
  const uniqueUserIds = Array.from(new Set(userIds.filter(Boolean)))
  const balances = new Map<string, number>()

  if (uniqueUserIds.length === 0) {
    return balances
  }

  const rows = await db
    .select({
      user_id: wallet_transactions.user_id,
      balance_cents: sql<string>`COALESCE(SUM(${wallet_transactions.amount_cents}), 0)`,
    })
    .from(wallet_transactions)
    .where(inArray(wallet_transactions.user_id, uniqueUserIds))
    .groupBy(wallet_transactions.user_id)

  for (const row of rows) {
    balances.set(row.user_id, toCents(row.balance_cents))
  }

  return balances
}

export async function getWalletTransactions(userId: string, limit = 40) {
  if (!userId) {
    return []
  }

  return await db
    .select()
    .from(wallet_transactions)
    .where(eq(wallet_transactions.user_id, userId))
    .orderBy(desc(wallet_transactions.created_at))
    .limit(limit)
}

export async function creditWallet({
  userId,
  amountCents,
  kind,
  reference,
  description,
}: {
  userId: string
  amountCents: number
  kind: string
  reference?: string | null
  description?: string | null
}) {
  const [row] = await db
    .insert(wallet_transactions)
    .values({
      user_id: userId,
      amount_cents: amountCents,
      kind,
      reference: reference ?? null,
      description: description ?? null,
    })
    .returning({ id: wallet_transactions.id })

  return row?.id ?? null
}

export interface PlaceBetInput {
  userId: string
  conditionId: string
  tokenId: string
  amountCents: number
}

export type PlaceBetResult = { ok: true; betId: string; eventSlug?: string } | { ok: false; error: string }

const MARKET_CLOSED_ERROR = 'As apostas deste mercado estão encerradas.'

/**
 * Mercado sem prazo (`end_time` nulo) fica aberto até o admin resolver.
 */
function isMarketClosed(endTime: Date | string | null) {
  if (endTime == null) {
    return false
  }

  const parsed = endTime instanceof Date ? endTime : new Date(endTime)

  return Number.isFinite(parsed.getTime()) && parsed.getTime() <= Date.now()
}

export async function placeBet({ userId, conditionId, tokenId, amountCents }: PlaceBetInput): Promise<PlaceBetResult> {
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return { ok: false, error: 'Informe um valor de aposta válido.' }
  }

  if (amountCents < 100) {
    return { ok: false, error: 'A aposta mínima é de R$ 1,00.' }
  }

  const [outcomeRow] = await db
    .select({ token_id: outcomes.token_id, outcome_index: outcomes.outcome_index })
    .from(outcomes)
    .where(and(eq(outcomes.condition_id, conditionId), eq(outcomes.token_id, tokenId)))
    .limit(1)

  if (!outcomeRow) {
    return { ok: false, error: 'Opção de mercado inválida.' }
  }

  const [marketRow] = await db
    .select({ is_resolved: markets.is_resolved, resolved: conditions.resolved, is_active: markets.is_active, end_time: markets.end_time })
    .from(markets)
    .innerJoin(conditions, eq(conditions.id, markets.condition_id))
    .where(eq(markets.condition_id, conditionId))
    .limit(1)

  if (!marketRow || marketRow.is_resolved || marketRow.resolved) {
    return { ok: false, error: 'Este mercado já foi resolvido.' }
  }

  if (!marketRow.is_active) {
    return { ok: false, error: 'Este mercado está fechado para apostas.' }
  }

  if (isMarketClosed(marketRow.end_time)) {
    return { ok: false, error: MARKET_CLOSED_ERROR }
  }

  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`)

      // Releitura travada do mercado: uma resolução concorrente não pode
      // aceitar aposta depois de encerrar/fechar o mercado.
      const [lockedMarket] = await tx
        .select({
          is_resolved: markets.is_resolved,
          is_active: markets.is_active,
          end_time: markets.end_time,
          condition_resolved: conditions.resolved,
          event_slug: events.slug,
        })
        .from(markets)
        .innerJoin(conditions, eq(conditions.id, markets.condition_id))
        .innerJoin(events, eq(events.id, markets.event_id))
        .where(eq(markets.condition_id, conditionId))
        .limit(1)
        .for('share')

      if (!lockedMarket || lockedMarket.is_resolved || lockedMarket.condition_resolved) {
        return { ok: false as const, error: 'Este mercado já foi resolvido.' }
      }

      if (!lockedMarket.is_active) {
        return { ok: false as const, error: 'Este mercado está fechado para apostas.' }
      }

      if (isMarketClosed(lockedMarket.end_time)) {
        return { ok: false as const, error: MARKET_CLOSED_ERROR }
      }

      const [balanceRow] = await tx
        .select({ balance_cents: sql<string>`COALESCE(SUM(${wallet_transactions.amount_cents}), 0)` })
        .from(wallet_transactions)
        .where(eq(wallet_transactions.user_id, userId))

      const balanceCents = toCents(balanceRow?.balance_cents)
      if (balanceCents < amountCents) {
        return { ok: false as const, error: 'Saldo insuficiente. Adicione saldo na carteira.' }
      }

      const [betRow] = await tx
        .insert(market_bets)
        .values({
          condition_id: conditionId,
          token_id: tokenId,
          outcome_index: Number(outcomeRow.outcome_index),
          user_id: userId,
          amount_cents: amountCents,
        })
        .returning({ id: market_bets.id })

      await tx.insert(wallet_transactions).values({
        user_id: userId,
        amount_cents: -amountCents,
        kind: 'bet',
        reference: betRow?.id ?? null,
        description: 'Aposta em mercado',
      })

      await tx
        .update(markets)
        .set({
          volume: sql`${markets.volume} + ${(amountCents / 100).toFixed(2)}`,
          // Volume de 24h é recalculado a partir das apostas reais, não
          // incrementado para sempre (antes ele só crescia e nunca zerava).
          volume_24h: sql`COALESCE((
            SELECT SUM(${market_bets.amount_cents}) / 100
            FROM ${market_bets}
            WHERE ${market_bets.condition_id} = ${conditionId}
              AND ${market_bets.created_at} >= NOW() - INTERVAL '24 hours'
          ), 0)`,
          updated_at: new Date(),
        })
        .where(eq(markets.condition_id, conditionId))

      return { ok: true as const, betId: betRow?.id ?? '', eventSlug: lockedMarket.event_slug ?? '' }
    })
  } catch (error) {
    console.error('Failed to place parimutuel bet.', error)
    return { ok: false, error: 'Não foi possível registrar a aposta. Tente novamente.' }
  }
}

export async function getPositionsForCondition(userId: string, conditionId: string): Promise<ParimutuelPosition[]> {
  if (!userId || !conditionId) {
    return []
  }

  const rows = await db
    .select({
      token_id: market_bets.token_id,
      outcome_index: market_bets.outcome_index,
      amount_cents: sql<string>`SUM(${market_bets.amount_cents})`,
      payout_cents: sql<string | null>`SUM(${market_bets.payout_cents})`,
      outcome_text: outcomes.outcome_text,
    })
    .from(market_bets)
    .innerJoin(outcomes, eq(outcomes.token_id, market_bets.token_id))
    .where(and(eq(market_bets.user_id, userId), eq(market_bets.condition_id, conditionId)))
    .groupBy(market_bets.token_id, market_bets.outcome_index, outcomes.outcome_text)

  return rows.map((row) => ({
    token_id: row.token_id,
    outcome_index: Number(row.outcome_index),
    outcome_text: row.outcome_text,
    amount_cents: toCents(row.amount_cents),
    payout_cents: row.payout_cents == null ? null : toCents(row.payout_cents),
  }))
}

export async function getUserBetsWithEvent(userId: string, limit = 50) {
  if (!userId) {
    return []
  }

  return await db
    .select({
      id: market_bets.id,
      condition_id: market_bets.condition_id,
      token_id: market_bets.token_id,
      amount_cents: market_bets.amount_cents,
      payout_cents: market_bets.payout_cents,
      settled_at: market_bets.settled_at,
      created_at: market_bets.created_at,
      outcome_text: outcomes.outcome_text,
      market_title: markets.title,
      market_slug: markets.slug,
      market_resolved: markets.is_resolved,
      event_title: events.title,
      event_slug: events.slug,
    })
    .from(market_bets)
    .innerJoin(outcomes, eq(outcomes.token_id, market_bets.token_id))
    .innerJoin(markets, eq(markets.condition_id, market_bets.condition_id))
    .innerJoin(events, eq(events.id, markets.event_id))
    .where(eq(market_bets.user_id, userId))
    .orderBy(desc(market_bets.created_at))
    .limit(limit)
}

/**
 * Resolve o mercado no modelo parimutuel: todo o pool é dividido entre as
 * apostas da opção vencedora, proporcionalmente ao valor apostado.
 *
 * A condição é travada (`FOR UPDATE`) durante todo o cálculo e cada aposta só
 * é liquidada se ainda estiver com `settled_at` nulo — duas resoluções
 * concorrentes não pagam o mesmo prêmio duas vezes.
 */
export async function settleConditionBetsInTransaction(
  tx: any,
  conditionId: string,
  winningTokenId: string,
) {
  await tx.select({ id: conditions.id }).from(conditions).where(eq(conditions.id, conditionId)).limit(1).for('update')

  const unsettledBets = await tx
    .select({
      id: market_bets.id,
      user_id: market_bets.user_id,
      token_id: market_bets.token_id,
      amount_cents: market_bets.amount_cents,
    })
    .from(market_bets)
    .where(and(eq(market_bets.condition_id, conditionId), isNull(market_bets.settled_at)))

  if (unsettledBets.length === 0) {
    return { totalCents: 0, winningCents: 0, payouts: 0 }
  }

  const { payouts, totalCents, winningCents } = computeBetPayouts(unsettledBets, winningTokenId)

  let paidBets = 0
  for (const bet of unsettledBets) {
    const isWinner = bet.token_id === winningTokenId
    const payoutCents = payouts.get(bet.id) ?? 0

    const settledRows = await tx
      .update(market_bets)
      .set({ payout_cents: payoutCents, settled_at: new Date() })
      .where(and(eq(market_bets.id, bet.id), isNull(market_bets.settled_at)))
      .returning({ id: market_bets.id })

    if (settledRows.length === 0) {
      continue
    }

    if (payoutCents > 0) {
      await tx.insert(wallet_transactions).values({
        user_id: bet.user_id,
        amount_cents: payoutCents,
        kind: 'payout',
        reference: bet.id,
        description: winningCents > 0 ? 'Prêmio de mercado' : 'Devolução de aposta',
      })
    }

    if (isWinner) {
      paidBets += 1
    }
  }

  return { totalCents, winningCents, payouts: paidBets }
}

export async function settleConditionBets(conditionId: string, winningTokenId: string) {
  return await db.transaction(async (tx) => {
    return await settleConditionBetsInTransaction(tx, conditionId, winningTokenId)
  })
}
