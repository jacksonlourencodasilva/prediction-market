import { and, desc, eq, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'

import { market_bets } from '@/lib/db/schema/betting/tables'
import { arcade_rounds } from '@/lib/db/schema/arcade/tables'
import { users } from '@/lib/db/schema/auth/tables'
import { db } from '@/lib/drizzle'
import { normalizeAddress } from '@/lib/wallet'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const user = searchParams.get('user')?.trim()
  if (!user) {
    return NextResponse.json({ positionsValue: 0, profitLoss: 0, predictions: 0, biggestWin: 0 })
  }

  try {
    // resolve user id by address/deposit wallet
    const [u] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`LOWER(${users.address}) = LOWER(${user}) OR LOWER(COALESCE(${users.deposit_wallet_address},'')) = LOWER(${user})`)
      .limit(1)

    if (!u) {
      return NextResponse.json({ positionsValue: 0, profitLoss: 0, predictions: 0, biggestWin: 0 })
    }

    const userId = u.id

    const [marketAgg] = await db
      .select({
        vol: sql<number>`COALESCE(SUM(${market_bets.amount_cents}),0)`,
        pnl: sql<number>`COALESCE(SUM(COALESCE(${market_bets.payout_cents},0) - ${market_bets.amount_cents}),0)`,
        count: sql<number>`COUNT(*)`,
        biggestWin: sql<number>`COALESCE(MAX(COALESCE(${market_bets.payout_cents},0) - ${market_bets.amount_cents}),0)`,
      })
      .from(market_bets)
      .where(eq(market_bets.user_id, userId))

    const [arcadeAgg] = await db
      .select({
        vol: sql<number>`COALESCE(SUM(${arcade_rounds.bet_cents}),0)`,
        pnl: sql<number>`COALESCE(SUM(${arcade_rounds.payout_cents} - ${arcade_rounds.bet_cents}),0)`,
        count: sql<number>`COUNT(*)`,
        biggestWin: sql<number>`COALESCE(MAX(${arcade_rounds.payout_cents} - ${arcade_rounds.bet_cents}),0)`,
      })
      .from(arcade_rounds)
      .where(and(eq(arcade_rounds.user_id, userId), sql`${arcade_rounds.status} IN ('won','lost')`))

    const positionsValue = (Number(marketAgg?.vol ?? 0) + Number(arcadeAgg?.vol ?? 0)) / 100
    const profitLoss = (Number(marketAgg?.pnl ?? 0) + Number(arcadeAgg?.pnl ?? 0)) / 100
    const predictions = Number(marketAgg?.count ?? 0) + Number(arcadeAgg?.count ?? 0)
    const biggestWin = Math.max(Number(marketAgg?.biggestWin ?? 0), Number(arcadeAgg?.biggestWin ?? 0)) / 100

    return NextResponse.json({ positionsValue, profitLoss, predictions, biggestWin }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Failed to load local portfolio snapshot', error)
    return NextResponse.json({ positionsValue: 0, profitLoss: 0, predictions: 0, biggestWin: 0 }, { status: 500 })
  }
}
