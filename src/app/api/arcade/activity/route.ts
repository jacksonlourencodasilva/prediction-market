import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'

import { arcade_rounds } from '@/lib/db/schema/arcade/tables'
import { users } from '@/lib/db/schema/auth/tables'
import { db } from '@/lib/drizzle'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const limit = Math.min(Math.max(Number(searchParams.get('limit') ?? 50), 1), 100)
  const offset = Math.max(Number(searchParams.get('offset') ?? 0), 0)
  const userFilter = searchParams.get('user')?.trim().toLowerCase() ?? ''

  try {
    const conditions = [inArray(arcade_rounds.status, ['won', 'lost'])]
    if (userFilter) {
      conditions.push(sql`LOWER(${users.address}) = ${userFilter}`)
    }

    const rows = await db
      .select({
        id: arcade_rounds.id,
        gameSlug: arcade_rounds.game_slug,
        betCents: arcade_rounds.bet_cents,
        payoutCents: arcade_rounds.payout_cents,
        status: arcade_rounds.status,
        settledAt: arcade_rounds.settled_at,
        createdAt: arcade_rounds.created_at,
        userId: arcade_rounds.user_id,
        username: users.username,
        address: users.address,
        image: users.image,
      })
      .from(arcade_rounds)
      .innerJoin(users, sql`${users.id} = ${arcade_rounds.user_id}`)
      .where(and(...conditions))
      .orderBy(desc(arcade_rounds.settled_at))
      .limit(limit)
      .offset(offset)

    const items = rows.map((row) => ({
      id: row.id,
      gameSlug: row.gameSlug,
      status: row.status,
      betCents: Number(row.betCents),
      payoutCents: Number(row.payoutCents),
      createdAt: (row.settledAt ?? row.createdAt)?.toISOString() ?? new Date().toISOString(),
      user: {
        id: row.userId,
        username: row.username || row.address,
        address: row.address,
        image: row.image || '',
      },
    }))

    return NextResponse.json({ items, hasMore: items.length === limit }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Failed to load arcade activity', error)
    return NextResponse.json({ items: [], hasMore: false }, { status: 500, headers: { 'Cache-Control': 'no-store' } })
  }
}
