import { and, desc, eq, gte, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'

import { arcade_rounds } from '@/lib/db/schema/arcade/tables'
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
  const period = parsePeriod(searchParams.get('period'))
  const order = parseOrder(searchParams.get('order'))
  const limit = Math.min(Math.max(Number(searchParams.get('limit') ?? 50), 1), 100)

  try {
    const start = periodStart(period)
    const conditions = [sql`${arcade_rounds.status} IN ('won', 'lost')`]
    if (start) {
      conditions.push(gte(arcade_rounds.settled_at, start))
    }

    const rows = await db
      .select({
        userId: arcade_rounds.user_id,
        username: users.username,
        address: users.address,
        image: users.image,
        depositWallet: users.deposit_wallet_address,
        vol: sql<number>`COALESCE(SUM(${arcade_rounds.bet_cents}), 0)`,
        pnl: sql<number>`COALESCE(SUM(${arcade_rounds.payout_cents} - ${arcade_rounds.bet_cents}), 0)`,
        rounds: sql<number>`COUNT(*)`,
        wins: sql<number>`COUNT(*) FILTER (WHERE ${arcade_rounds.status} = 'won')`,
      })
      .from(arcade_rounds)
      .innerJoin(users, eq(users.id, arcade_rounds.user_id))
      .where(and(...conditions))
      .groupBy(arcade_rounds.user_id, users.username, users.address, users.image, users.deposit_wallet_address)
      .orderBy(order === 'volume' ? desc(sql`COALESCE(SUM(${arcade_rounds.bet_cents}), 0)`) : desc(sql`COALESCE(SUM(${arcade_rounds.payout_cents} - ${arcade_rounds.bet_cents}), 0)`))
      .limit(limit)

    const entries = rows.map((row, index) => ({
      rank: index + 1,
      proxyWallet: row.depositWallet || row.address,
      address: row.address,
      userName: row.username || row.address,
      profileImage: row.image || '',
      vol: Number(row.vol) / 100,
      pnl: Number(row.pnl) / 100,
      rounds: Number(row.rounds),
      wins: Number(row.wins),
    }))

    return NextResponse.json(entries, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Failed to load arcade leaderboard', error)
    return NextResponse.json([], { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}