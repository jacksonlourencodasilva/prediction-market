import { and, desc, eq, gte, ilike, inArray, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'

import { market_bets } from '@/lib/db/schema/betting/tables'
import { conditions, events, event_tags, markets, tags } from '@/lib/db/schema/events/tables'
import { users } from '@/lib/db/schema/auth/tables'
import { db } from '@/lib/drizzle'

type Period = 'today' | 'weekly' | 'monthly' | 'all'
type Order = 'profit' | 'volume'

function parsePeriod(value: string | null): Period {
  if (value === 'today' || value === 'weekly' || value === 'monthly' || value === 'all') {
    return value
  }
  return 'monthly'
}

function parseOrder(value: string | null): Order {
  return value === 'volume' ? 'volume' : 'profit'
}

function periodStart(period: Period): Date | null {
  const now = Date.now()
  if (period === 'today') { return new Date(now - 24 * 60 * 60 * 1000) }
  if (period === 'weekly') { return new Date(now - 7 * 24 * 60 * 60 * 1000) }
  if (period === 'monthly') { return new Date(now - 30 * 24 * 60 * 60 * 1000) }
  return null
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const period = parsePeriod(searchParams.get('period') ?? searchParams.get('timePeriod'))
  const order = parseOrder(searchParams.get('order') ?? searchParams.get('orderBy'))
  const category = (searchParams.get('category') ?? 'OVERALL').toLowerCase()
  const limit = Math.min(Math.max(Number(searchParams.get('limit') ?? 50), 1), 100)
  const offset = Math.max(Number(searchParams.get('offset') ?? 0), 0)
  const userName = searchParams.get('userName')?.trim()
  const user = searchParams.get('user')?.trim()

  try {
    const start = periodStart(period)
    const conditionsList: any[] = []
    if (start) {
      conditionsList.push(gte(market_bets.created_at, start))
    }
    if (userName) {
      conditionsList.push(ilike(users.username, `%${userName}%`))
    }

    // category filter via event tags
    let categoryCondition: any = null
    if (category && category !== 'overall' && category !== 'all') {
      categoryCondition = sql`EXISTS (
        SELECT 1 FROM ${event_tags} et
        JOIN ${tags} t ON t.id = et.tag_id
        WHERE et.event_id = ${events.id} AND LOWER(t.slug) = ${category}
      )`
    }

    const baseWhere = conditionsList.length ? and(...conditionsList) : undefined

    const rows = await db
      .select({
        userId: market_bets.user_id,
        username: users.username,
        address: users.address,
        image: users.image,
        depositWallet: users.deposit_wallet_address,
        vol: sql<number>`COALESCE(SUM(${market_bets.amount_cents}), 0)`,
        pnl: sql<number>`COALESCE(SUM(COALESCE(${market_bets.payout_cents}, 0) - ${market_bets.amount_cents}), 0)`,
        bets: sql<number>`COUNT(*)`,
        wins: sql<number>`COUNT(*) FILTER (WHERE ${market_bets.payout_cents} IS NOT NULL AND ${market_bets.payout_cents} > ${market_bets.amount_cents})`,
      })
      .from(market_bets)
      .innerJoin(users, eq(users.id, market_bets.user_id))
      .innerJoin(markets, eq(markets.condition_id, market_bets.condition_id))
      .innerJoin(events, eq(events.id, markets.event_id))
      .where(and(baseWhere, categoryCondition))
      .groupBy(market_bets.user_id, users.username, users.address, users.image, users.deposit_wallet_address)
      .orderBy(order === 'volume' ? desc(sql`COALESCE(SUM(${market_bets.amount_cents}), 0)`) : desc(sql`COALESCE(SUM(COALESCE(${market_bets.payout_cents}, 0) - ${market_bets.amount_cents}), 0)`))
      .limit(limit + (user ? 0 : 0))
      .offset(offset)

    let entries = rows.map((row, index) => ({
      rank: offset + index + 1,
      proxyWallet: row.depositWallet || row.address,
      address: row.address,
      userName: row.username || row.address,
      profileImage: row.image || '',
      vol: Number(row.vol) / 100,
      pnl: Number(row.pnl) / 100,
      bets: Number(row.bets),
      wins: Number(row.wins),
    }))

    if (user) {
      const normalized = user.toLowerCase()
      const found = entries.find((e) => (e.proxyWallet || e.address).toLowerCase() === normalized)
      entries = found ? [found] : []
    }

    return NextResponse.json(entries, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Failed to load local leaderboard', error)
    return NextResponse.json([], { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}
