import { desc, inArray, sql } from 'drizzle-orm'
import { NextResponse } from 'next/server'

import { GLOBAL_ACTIVITY_MAX_OFFSET, GLOBAL_ACTIVITY_PAGE_SIZE, type GlobalActivityItem } from '@/lib/activity/global'
import { loadAllowedMarketCreatorWallets } from '@/lib/allowed-market-creators-server'
import { DEFAULT_ERROR_MESSAGE } from '@/lib/constants'
import { getDataApiUrl, isDataApiConfigured } from '@/lib/data-api/client'
import { mapDataApiActivityToActivityOrder, type DataApiActivity } from '@/lib/data-api/user'
import { db } from '@/lib/drizzle'
import { ARCADE_GAMES } from '@/lib/arcade/games'
import { arcade_rounds } from '@/lib/db/schema/arcade/tables'
import { users } from '@/lib/db/schema/auth/tables'

interface ActivityMarketMetadata {
  creator: string | null
  categoryTags: string[]
}

interface ActivityEventRow {
  id: string
  eventTags: Array<{ tag: { slug: string } | null }>
}

function normalizeWalletAddress(value: string | null | undefined) {
  const normalized = value?.trim().toLowerCase()
  return normalized || null
}

function normalizeConditionId(value: string | null | undefined) {
  const normalized = value?.trim().toLowerCase()
  return normalized || null
}

function parsePositiveInteger(value: string | null, fallback: number) {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function parseNonNegativeInteger(value: string | null, fallback: number) {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}

async function loadActivityMarketMetadata(conditionIds: string[]) {
  if (conditionIds.length === 0) {
    return new Map<string, ActivityMarketMetadata>()
  }

  const rows = await db.query.markets.findMany({
    where: { RAW: (table) => inArray(sql<string>`LOWER(${table.condition_id})`, conditionIds) },
    columns: {
      condition_id: true,
      event_id: true,
    },
    with: {
      condition: {
        columns: {
          creator: true,
        },
      },
    },
  })

  const eventIds = [...new Set(rows.map((row) => row.event_id))]
  const eventRows =
    eventIds.length === 0
      ? []
      : ((await db.query.events.findMany({
          where: { RAW: (table) => inArray(table.id, eventIds) },
          columns: {
            id: true,
          },
          with: {
            eventTags: {
              with: {
                tag: {
                  columns: {
                    slug: true,
                  },
                },
              },
            },
          },
        })) as ActivityEventRow[])
  const eventTagsById = new Map(
    eventRows.map((event) => [
      event.id,
      event.eventTags.flatMap((eventTag) => (eventTag.tag?.slug ? [eventTag.tag.slug] : [])),
    ]),
  )

  return new Map(
    rows.map((row) => [
      row.condition_id.toLowerCase(),
      {
        creator: row.condition?.creator ?? null,
        categoryTags: eventTagsById.get(row.event_id) ?? [],
      },
    ]),
  )
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedLimit = parsePositiveInteger(searchParams.get('limit'), GLOBAL_ACTIVITY_PAGE_SIZE)
  const requestedOffset = parseNonNegativeInteger(searchParams.get('offset'), 0)
  const limit = Math.min(requestedLimit, GLOBAL_ACTIVITY_PAGE_SIZE)
  const offset = Math.min(requestedOffset, GLOBAL_ACTIVITY_MAX_OFFSET)

  const dataApiConfigured = isDataApiConfigured()

  try {
    const items: GlobalActivityItem[] = []

    if (dataApiConfigured) {
      const { data: allowedCreators, error: allowedCreatorsError } = await loadAllowedMarketCreatorWallets()
      if (allowedCreatorsError || !allowedCreators) {
        throw new Error(allowedCreatorsError ?? 'Failed to load allowed market creators.')
      }

      const params = new URLSearchParams({
        limit: limit.toString(),
        offset: offset.toString(),
        takerOnly: 'true',
      })
      const response = await fetch(`${getDataApiUrl()}/trades?${params.toString()}`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      })

      if (!response.ok) {
        throw new Error(`Data API activity request failed (${response.status}).`)
      }

      const payload: unknown = await response.json()
      if (!Array.isArray(payload)) {
        throw new Error('Unexpected response from data service.')
      }

      const activities = payload as DataApiActivity[]
      const conditionIds = activities
        .map((activity) => normalizeConditionId(activity.conditionId))
        .filter((conditionId): conditionId is string => conditionId !== null)
      const metadataByCondition = await loadActivityMarketMetadata([...new Set(conditionIds)])
      const allowedCreatorSet = new Set(allowedCreators.map((creator) => normalizeWalletAddress(creator)).filter(Boolean))

      for (const activity of activities) {
      const conditionId = normalizeConditionId(activity.conditionId)
      if (!conditionId) {
        continue
      }

      const metadata = metadataByCondition.get(conditionId)
      const creator = normalizeWalletAddress(metadata?.creator)
      if (!metadata || !creator || !allowedCreatorSet.has(creator)) {
        continue
      }

      const order = mapDataApiActivityToActivityOrder(activity)
      items.push({
        id: order.id,
        categoryTags: metadata.categoryTags,
        order,
      })
      }
    }

    // Inclui rodadas de jogos (arcade) no feed de atividade.
    try {
      const arcadeRows = await db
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
        .where(sql`${arcade_rounds.status} IN ('won', 'lost')`)
        .orderBy(desc(arcade_rounds.settled_at))
        .limit(100)

      const gameBySlug = new Map(ARCADE_GAMES.map((g) => [g.slug, g]))
      for (const row of arcadeRows) {
        const game = gameBySlug.get(row.gameSlug)
        const bet = Number(row.betCents) / 100
        const payout = Number(row.payoutCents) / 100
        const createdAt = (row.settledAt ?? row.createdAt)?.toISOString() ?? new Date().toISOString()
        const order: any = {
          id: `arcade:${row.id}`,
          type: 'TRADE',
          user: {
            id: row.userId,
            username: row.username || row.address,
            address: row.address,
            image: row.image || '',
            created_at: createdAt,
          },
          side: 'buy',
          amount: bet.toFixed(2),
          price: '1',
          outcome: {
            index: 0,
            text: row.status === 'won' ? 'Ganho' : 'Perda',
          },
          market: {
            condition_id: undefined,
            title: game?.name ?? row.gameSlug,
            slug: row.gameSlug,
            icon_url: game?.cover ?? '',
            event: { slug: row.gameSlug, show_market_icons: true },
          },
          total_value: payout,
          created_at: createdAt,
          status: row.status,
        }
        items.push({
          id: order.id,
          categoryTags: ['arcade'],
          order,
        })
      }
    } catch (arcadeError) {
      console.error('Failed to load arcade activity', arcadeError)
    }

    items.sort((a, b) => Date.parse(b.order.created_at) - Date.parse(a.order.created_at))

    const hasMore = items.length > offset + limit
    const paged = items.slice(offset, offset + limit)
    return NextResponse.json(
      {
        items: paged,
        hasMore,
        nextOffset: hasMore ? offset + limit : null,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('Failed to load global activity', error)
    return NextResponse.json({ error: DEFAULT_ERROR_MESSAGE }, { status: 500 })
  }
}
