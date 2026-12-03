import { randomBytes } from 'node:crypto'

import { and, desc, eq, inArray, sql } from 'drizzle-orm'

import { revalidateTag } from 'next/cache'

import { users } from '@/lib/db/schema/auth/tables'
import { market_bets, wallet_transactions } from '@/lib/db/schema/betting/tables'
import { conditions, events, markets, outcomes } from '@/lib/db/schema/events/tables'
import { db } from '@/lib/drizzle'
import { cacheTags } from '@/lib/cache-tags'
import { settleConditionBetsInTransaction } from '@/lib/parimutuel'
import { slugifyText } from '@/lib/slug'

export interface AdminEventInput {
  title: string
  iconUrl?: string | null
  endDate?: string | null
  markets: string[]
}

function createConditionId() {
  return `0x${randomBytes(32).toString('hex')}`
}

function createTokenId() {
  return BigInt(`0x${randomBytes(32).toString('hex')}`).toString()
}

function parseDate(value?: string | null) {
  if (!value) {
    return null
  }

  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }

  // O formulário do admin usa `<input type="date">`, que envia apenas
  // `YYYY-MM-DD`. Sem hora, `new Date('2026-01-31')` vira meia-noite UTC, ou
  // seja, 21h do dia anterior no Brasil. Aqui interpretamos a data sem hora
  // como o fim do dia no fuso local.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed)
  if (dateOnly) {
    const year = Number(dateOnly[1])
    const month = Number(dateOnly[2])
    const day = Number(dateOnly[3])
    const parsed = new Date(year, month - 1, day, 23, 59, 59, 999)

    if (Number.isNaN(parsed.getTime()) || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
      return null
    }

    return parsed
  }

  const parsed = new Date(trimmed)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function slugifyQuestion(question: string, fallbackIndex: number) {
  const slug = slugifyText(question)

  return slug || `mercado-${fallbackIndex + 1}`
}

type AdminTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Cria as condições, as opções Sim/Não e os mercados de um evento. Usado tanto
 * na criação quanto ao adicionar mercados a um evento que já existe.
 */
async function insertAdminMarketRows(
  tx: AdminTransaction,
  { eventId, questions, endTime }: { eventId: string; questions: string[]; endTime: Date | null },
) {
  for (const [index, question] of questions.entries()) {
    const conditionId = createConditionId()
    const marketSlug = slugifyQuestion(question, index)

    await tx.insert(conditions).values({
      id: conditionId,
      oracle: '0x0000000000000000000000000000000000000000',
      question_id: conditionId,
      resolved: false,
    })

    await tx.insert(outcomes).values([
      {
        token_id: createTokenId(),
        condition_id: conditionId,
        outcome_text: 'Sim',
        outcome_index: 0,
      },
      {
        token_id: createTokenId(),
        condition_id: conditionId,
        outcome_text: 'Não',
        outcome_index: 1,
      },
    ])

    await tx.insert(markets).values({
      condition_id: conditionId,
      event_id: eventId,
      title: question,
      slug: marketSlug,
      short_title: question,
      question,
      is_active: true,
      is_resolved: false,
      end_time: endTime,
    })
  }
}

/**
 * Recalcula do banco os contadores de mercados do evento (nunca incremento ou
 * decremento cego, que fica defasado após resoluções) e devolve quantos
 * mercados continuam abertos.
 */
async function syncEventMarketCounts(tx: AdminTransaction, eventId: string) {
  const [row] = await tx
    .update(events)
    .set({
      active_markets_count: sql`(
        SELECT COUNT(*) FROM ${markets}
        WHERE ${markets.event_id} = ${eventId} AND ${markets.is_resolved} = false
      )`,
      total_markets_count: sql`(
        SELECT COUNT(*) FROM ${markets} WHERE ${markets.event_id} = ${eventId}
      )`,
      updated_at: new Date(),
    })
    .where(eq(events.id, eventId))
    .returning({ active_markets_count: events.active_markets_count })

  return row?.active_markets_count ?? 0
}

export async function createAdminEvent(input: AdminEventInput) {
  const title = input.title.trim()
  const marketInputs = input.markets.map((question) => question.trim()).filter(Boolean)

  if (!title) {
    throw new Error('Informe o título do evento.')
  }

  if (marketInputs.length === 0) {
    throw new Error('Informe pelo menos um mercado.')
  }

  const baseSlug = slugifyText(title) || `evento-${Date.now()}`

  return await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ slug: events.slug })
      .from(events)
      .where(eq(events.slug, baseSlug))
      .limit(1)

    const eventSlug = existing ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug
    const endDate = parseDate(input.endDate)

    if (endDate && endDate.getTime() <= Date.now()) {
      throw new Error('A data de encerramento precisa estar no futuro.')
    }

    const [event] = await tx
      .insert(events)
      .values({
        slug: eventSlug,
        title,
        icon_url: input.iconUrl?.trim() || null,
        status: 'active',
        start_date: new Date(),
        end_date: endDate,
        active_markets_count: marketInputs.length,
        total_markets_count: marketInputs.length,
        is_hidden: false,
        is_polymarket_mirror: false,
      })
      .returning({ id: events.id, slug: events.slug })

    if (!event) {
      throw new Error('Não foi possível criar o evento.')
    }

    await insertAdminMarketRows(tx, { eventId: event.id, questions: marketInputs, endTime: endDate })

    return { eventId: event.id, eventSlug: event.slug }
  })
}

export interface AdminEventUpdateInput {
  id: string
  title: string
  iconUrl?: string | null
  endDate?: string | null
  applyEndDateToMarkets?: boolean
}

/**
 * Edita os campos do evento que o admin informa na criação (título, ícone e
 * data de encerramento). O slug não muda, então os links públicos existentes
 * continuam válidos. A data nova só é replicada nos mercados quando o admin
 * marca a opção — mercados já resolvidos nunca são tocados.
 */
export async function updateAdminEvent(input: AdminEventUpdateInput) {
  const eventId = input.id.trim()
  const title = input.title.trim()

  if (!eventId) {
    throw new Error('Evento não encontrado.')
  }

  if (!title) {
    throw new Error('Informe o título do evento.')
  }

  const endDate = parseDate(input.endDate)

  if (endDate && endDate.getTime() <= Date.now()) {
    throw new Error('A data de encerramento precisa estar no futuro.')
  }

  const iconUrl = input.iconUrl?.trim() || null

  const result = await db.transaction(async (tx) => {
    const [eventRow] = await tx
      .select({ id: events.id, slug: events.slug })
      .from(events)
      .where(eq(events.id, eventId))
      .limit(1)

    if (!eventRow) {
      throw new Error('Evento não encontrado.')
    }

    await tx
      .update(events)
      .set({ title, icon_url: iconUrl, end_date: endDate, updated_at: new Date() })
      .where(eq(events.id, eventId))

    let updatedMarkets = 0

    if (input.applyEndDateToMarkets) {
      const updated = await tx
        .update(markets)
        .set({ end_time: endDate, updated_at: new Date() })
        .where(and(eq(markets.event_id, eventId), eq(markets.is_resolved, false)))
        .returning({ condition_id: markets.condition_id })

      updatedMarkets = updated.length
    }

    return { eventSlug: eventRow.slug, updatedMarkets }
  })

  revalidateTag(cacheTags.eventsList, { expire: 0 })
  revalidateTag(cacheTags.event(result.eventSlug), { expire: 0 })

  return result
}

/**
 * Adiciona novos mercados Sim/Não a um evento que já existe. A data de
 * encerramento do evento é herdada pelos mercados novos.
 */
export async function addAdminMarketsToEvent({ eventId, questions }: { eventId: string; questions: string[] }) {
  const targetEventId = eventId.trim()
  const marketInputs = questions.map((question) => question.trim()).filter(Boolean)

  if (!targetEventId) {
    throw new Error('Evento não encontrado.')
  }

  if (marketInputs.length === 0) {
    throw new Error('Informe pelo menos um mercado.')
  }

  const result = await db.transaction(async (tx) => {
    const [eventRow] = await tx
      .select({
        id: events.id,
        slug: events.slug,
        status: events.status,
        end_date: events.end_date,
      })
      .from(events)
      .where(eq(events.id, targetEventId))
      .limit(1)
      .for('update')

    if (!eventRow) {
      throw new Error('Evento não encontrado.')
    }

    if (eventRow.status === 'resolved') {
      throw new Error('Evento encerrado não aceita novos mercados.')
    }

    if (eventRow.end_date && eventRow.end_date.getTime() <= Date.now()) {
      throw new Error('O evento já passou da data de encerramento. Atualize a data antes de adicionar mercados.')
    }

    await insertAdminMarketRows(tx, {
      eventId: eventRow.id,
      questions: marketInputs,
      endTime: eventRow.end_date,
    })

    // Um evento arquivado ou em rascunho volta a aparecer ao receber mercados.
    await tx.update(events).set({ status: 'active' }).where(eq(events.id, eventRow.id))
    await syncEventMarketCounts(tx, eventRow.id)

    return { eventSlug: eventRow.slug, added: marketInputs.length }
  })

  revalidateTag(cacheTags.eventsList, { expire: 0 })
  revalidateTag(cacheTags.event(result.eventSlug), { expire: 0 })

  return result
}

/**
 * Remove um mercado criado por engano. Só é permitido enquanto não houver
 * apostas: mercado com apostas precisa ser cancelado (estorno) primeiro, senão
 * o dinheiro dos usuários sairia sem contrapartida.
 */
export async function removeAdminMarket({ conditionId }: { conditionId: string }) {
  const targetId = conditionId.trim()

  if (!targetId) {
    throw new Error('Mercado não encontrado.')
  }

  const result = await db.transaction(async (tx) => {
    const [marketRow] = await tx
      .select({
        is_resolved: markets.is_resolved,
        event_id: markets.event_id,
        event_slug: events.slug,
      })
      .from(markets)
      .innerJoin(events, eq(events.id, markets.event_id))
      .where(eq(markets.condition_id, targetId))
      .limit(1)
      .for('update')

    if (!marketRow) {
      throw new Error('Mercado não encontrado.')
    }

    if (marketRow.is_resolved) {
      throw new Error('Mercado já resolvido não pode ser removido.')
    }

    const [betsRow] = await tx
      .select({ count: sql<string>`COUNT(*)` })
      .from(market_bets)
      .where(eq(market_bets.condition_id, targetId))

    if (Number(betsRow?.count ?? 0) > 0) {
      throw new Error('Este mercado já tem apostas. Cancele o mercado para estornar antes de removê-lo.')
    }

    // `markets` e `outcomes` caem junto pelo FK em cascata de `conditions`.
    await tx.delete(conditions).where(eq(conditions.id, targetId))
    await syncEventMarketCounts(tx, marketRow.event_id)

    return { eventSlug: marketRow.event_slug }
  })

  revalidateTag(cacheTags.eventsList, { expire: 0 })
  revalidateTag(cacheTags.event(result.eventSlug), { expire: 0 })

  return result
}

export async function listAdminEvents(limit = 50) {
  return await db
    .select({
      id: events.id,
      slug: events.slug,
      title: events.title,
      icon_url: events.icon_url,
      status: events.status,
      end_date: events.end_date,
      created_at: events.created_at,
      market_count: sql<string>`(
        SELECT COUNT(*) FROM markets WHERE markets.event_id = ${events.id}
      )`,
    })
    .from(events)
    .orderBy(desc(events.created_at))
    .limit(limit)
}

export async function listAdminMarkets(limit = 100) {
  const rows = await db
    .select({
      condition_id: markets.condition_id,
      title: markets.title,
      event_slug: events.slug,
      event_title: events.title,
      is_active: markets.is_active,
      is_resolved: markets.is_resolved,
      volume: markets.volume,
      end_time: markets.end_time,
    })
    .from(markets)
    .innerJoin(events, eq(events.id, markets.event_id))
    .orderBy(desc(markets.created_at))
    .limit(limit)

  if (rows.length === 0) {
    return []
  }

  const marketRows = await db
    .select({
      token_id: outcomes.token_id,
      condition_id: outcomes.condition_id,
      outcome_index: outcomes.outcome_index,
      outcome_text: outcomes.outcome_text,
      is_winning_outcome: outcomes.is_winning_outcome,
    })
    .from(outcomes)
    .where(inArray(outcomes.condition_id, rows.map((row) => row.condition_id)))

  const outcomesByConditionId = new Map<string, typeof marketRows>()
  for (const outcomeRow of marketRows) {
    const list = outcomesByConditionId.get(outcomeRow.condition_id) ?? []
    list.push(outcomeRow)
    outcomesByConditionId.set(outcomeRow.condition_id, list)
  }

  return rows.map((row) => ({
    ...row,
    volume: Number(row.volume ?? 0),
    outcomes: (outcomesByConditionId.get(row.condition_id) ?? []).sort(
      (left, right) => Number(left.outcome_index) - Number(right.outcome_index),
    ),
  }))
}

interface ResolvableMarket {
  condition_id: string
  event_id: string
  event_slug: string
  is_resolved: boolean
  condition_resolved: boolean | null
}

async function loadResolvableMarket(conditionId: string): Promise<ResolvableMarket> {
  const [marketRow] = await db
    .select({
      condition_id: markets.condition_id,
      event_id: markets.event_id,
      event_slug: events.slug,
      is_resolved: markets.is_resolved,
      condition_resolved: conditions.resolved,
    })
    .from(markets)
    .innerJoin(conditions, eq(conditions.id, markets.condition_id))
    .innerJoin(events, eq(events.id, markets.event_id))
    .where(eq(markets.condition_id, conditionId))
    .limit(1)

  if (!marketRow) {
    throw new Error('Mercado não encontrado.')
  }

  if (marketRow.is_resolved || marketRow.condition_resolved) {
    throw new Error('Este mercado já foi resolvido.')
  }

  return marketRow
}

/**
 * Liquidação e atualização de estado na MESMA transação: as apostas, o prêmio,
 * as flags do mercado/condição/opção e os contadores do evento só são
 * visíveis juntos. `winningTokenId` nulo cancela o mercado e devolve o valor
 * apostado (estorno).
 */
async function finalizeMarket({
  conditionId,
  eventId,
  winningTokenId,
}: {
  conditionId: string
  eventId: string
  winningTokenId: string | null
}) {
  return await db.transaction(async (tx) => {
    // Trava o mercado para impedir aposta concorrente durante a liquidação.
    await tx
      .select({ condition_id: markets.condition_id })
      .from(markets)
      .innerJoin(conditions, eq(conditions.id, markets.condition_id))
      .where(eq(markets.condition_id, conditionId))
      .limit(1)
      .for('update')

    // Token vazio = nenhuma aposta vencedora, então o engine devolve o stake.
    const result = await settleConditionBetsInTransaction(tx, conditionId, winningTokenId ?? '')

    await tx.update(conditions).set({ resolved: true, updated_at: new Date() }).where(eq(conditions.id, conditionId))
    await tx
      .update(outcomes)
      .set({ is_winning_outcome: false, updated_at: new Date() })
      .where(eq(outcomes.condition_id, conditionId))

    if (winningTokenId) {
      await tx
        .update(outcomes)
        .set({ is_winning_outcome: true, payout_value: '1', updated_at: new Date() })
        .where(eq(outcomes.token_id, winningTokenId))
    }

    await tx
      .update(markets)
      .set({ is_resolved: true, is_active: false, updated_at: new Date() })
      .where(eq(markets.condition_id, conditionId))

    const activeMarkets = await syncEventMarketCounts(tx, eventId)

    if (activeMarkets === 0) {
      await tx
        .update(events)
        .set({ status: 'resolved', resolved_at: new Date(), updated_at: new Date() })
        .where(eq(events.id, eventId))
    }

    return result
  })
}

export async function resolveAdminMarket({ conditionId, winningTokenId }: { conditionId: string; winningTokenId: string }) {
  const marketRow = await loadResolvableMarket(conditionId)

  const [outcomeRow] = await db
    .select({ token_id: outcomes.token_id })
    .from(outcomes)
    .where(and(eq(outcomes.condition_id, conditionId), eq(outcomes.token_id, winningTokenId)))
    .limit(1)

  if (!outcomeRow) {
    throw new Error('Opção vencedora inválida.')
  }

  const settlement = await finalizeMarket({
    conditionId,
    eventId: marketRow.event_id,
    winningTokenId,
  })

  revalidateTag(cacheTags.eventsList, { expire: 0 })
  revalidateTag(cacheTags.event(marketRow.event_slug), { expire: 0 })

  return settlement
}

/**
 * Cancela o mercado e estorna todo o valor apostado, sem opção vencedora.
 */
export async function cancelAdminMarket({ conditionId }: { conditionId: string }) {
  const marketRow = await loadResolvableMarket(conditionId)

  const settlement = await finalizeMarket({
    conditionId,
    eventId: marketRow.event_id,
    winningTokenId: null,
  })

  revalidateTag(cacheTags.eventsList, { expire: 0 })
  revalidateTag(cacheTags.event(marketRow.event_slug), { expire: 0 })

  return settlement
}

export async function updateAdminMarket({
  conditionId,
  question,
  endDate,
}: {
  conditionId: string
  question?: string | null
  endDate?: string | null
}) {
  const marketRow = await loadResolvableMarket(conditionId)
  const nextQuestion = (question ?? '').trim()
  const hasQuestion = nextQuestion.length > 0
  const hasEndDate = typeof endDate !== 'undefined'

  if (!hasQuestion && !hasEndDate) {
    throw new Error('Nada para atualizar.')
  }

  const nextEndDate = hasEndDate ? parseDate(endDate) : undefined

  await db
    .update(markets)
    .set({
      ...(hasQuestion ? { title: nextQuestion, short_title: nextQuestion, question: nextQuestion } : {}),
      ...(hasEndDate ? { end_time: nextEndDate } : {}),
      updated_at: new Date(),
    })
    .where(eq(markets.condition_id, conditionId))

  revalidateTag(cacheTags.eventsList, { expire: 0 })
  revalidateTag(cacheTags.event(marketRow.event_slug), { expire: 0 })
}

export type AdminBalanceMode = 'set' | 'add' | 'remove'

export class AdminBalanceError extends Error {}

/**
 * Define ou altera o saldo de um usuário direto pelo admin. O ajuste entra no
 * extrato como lançamento (`admin_credit`/`admin_debit`), então o saldo segue
 * sendo a soma de `wallet_transactions` — nunca um valor paralelo.
 */
export async function adjustUserBalance({
  userId,
  mode,
  amountCents,
  adminUserId,
}: {
  userId: string
  mode: AdminBalanceMode
  amountCents: number
  adminUserId?: string | null
}) {
  if (!['set', 'add', 'remove'].includes(mode)) {
    throw new AdminBalanceError('Operação de saldo inválida.')
  }

  if (!Number.isInteger(amountCents) || amountCents < 0) {
    throw new AdminBalanceError('Informe um valor válido, em reais.')
  }

  if (mode !== 'set' && amountCents === 0) {
    throw new AdminBalanceError('Informe um valor maior que zero.')
  }

  return await db.transaction(async (tx) => {
    // Trava o usuário para que dois ajustes simultâneos não calculem o mesmo
    // saldo inicial (e o "definir saldo" não perca uma alteração no meio).
    const [lockedUser] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .for('update')

    if (!lockedUser) {
      throw new AdminBalanceError('Usuário não encontrado.')
    }

    const [balanceRow] = await tx
      .select({ balance_cents: sql<string>`COALESCE(SUM(${wallet_transactions.amount_cents}), 0)` })
      .from(wallet_transactions)
      .where(eq(wallet_transactions.user_id, userId))

    const currentCents = Number(balanceRow?.balance_cents ?? 0)
    const deltaCents =
      mode === 'set' ? amountCents - currentCents : mode === 'add' ? amountCents : -amountCents
    const nextCents = currentCents + deltaCents

    if (nextCents < 0) {
      throw new AdminBalanceError('Saldo insuficiente para este débito.')
    }

    if (deltaCents !== 0) {
      await tx.insert(wallet_transactions).values({
        user_id: userId,
        amount_cents: deltaCents,
        kind: deltaCents > 0 ? 'admin_credit' : 'admin_debit',
        reference: adminUserId ?? null,
        description:
          mode === 'set'
            ? 'Saldo definido pelo admin'
            : deltaCents > 0
              ? 'Crédito manual do admin'
              : 'Débito manual do admin',
      })
    }

    return { balanceCents: nextCents, previousCents: currentCents }
  })
}
