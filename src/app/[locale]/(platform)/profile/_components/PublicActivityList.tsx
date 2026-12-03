'use client'

import { useExtracted } from 'next-intl'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import type { ActivitySort, ActivityTypeFilter } from '@/app/[locale]/(platform)/profile/_types/PublicActivityTypes'

import { usePublicActivityQuery } from '@/app/[locale]/(platform)/profile/_hooks/usePublicActivityQuery'
import { ARCADE_GAMES } from '@/lib/arcade/games'
import {
  buildActivityCsv,
  getActivityTimestampMs,
  matchesSearchQuery,
  matchesTypeFilter,
  normalizeActivityHistoryDisplay,
  toNumeric,
} from '@/app/[locale]/(platform)/profile/_utils/PublicActivityUtils'
import { useInfiniteLoadMore } from '@/hooks/useInfiniteLoadMore'
import { useSiteIdentity } from '@/hooks/useSiteIdentity'

import PublicActivityFilters from './PublicActivityFilters'
import PublicActivityTable from './PublicActivityTable'

interface PublicActivityListProps {
  userAddress: string
}

type PublicActivityItem = ReturnType<typeof usePublicActivityQuery>['data'] extends infer T
  ? T extends { pages: (infer P)[] }
    ? P extends (infer Item)[]
      ? Item
      : never
    : never
  : never

function usePublicActivityFilters() {
  const [searchQuery, setSearchQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<ActivityTypeFilter>('all')
  const [sortFilter, setSortFilter] = useState<ActivitySort>('newest')

  return { searchQuery, setSearchQuery, typeFilter, setTypeFilter, sortFilter, setSortFilter }
}

function useVisibleActivities({
  data,
  arcadeActivities,
  searchQuery,
  typeFilter,
  sortFilter,
}: {
  data: ReturnType<typeof usePublicActivityQuery>['data']
  arcadeActivities: any[]
  searchQuery: string
  typeFilter: ActivityTypeFilter
  sortFilter: ActivitySort
}) {
  const activities = useMemo(() => normalizeActivityHistoryDisplay([...(data?.pages.flat() ?? []), ...arcadeActivities]), [data?.pages, arcadeActivities])
  const visibleActivities = useMemo(() => {
    const filtered = activities
      .filter((activity) => matchesSearchQuery(activity, searchQuery))
      .filter((activity) => matchesTypeFilter(activity, typeFilter))

    const sorted = [...filtered]
    sorted.sort((a, b) => {
      if (sortFilter === 'oldest') {
        return getActivityTimestampMs(a) - getActivityTimestampMs(b)
      }
      if (sortFilter === 'value') {
        return Math.abs(toNumeric(b.total_value)) - Math.abs(toNumeric(a.total_value))
      }
      if (sortFilter === 'shares') {
        return Math.abs(toNumeric(b.amount)) - Math.abs(toNumeric(a.amount))
      }
      return getActivityTimestampMs(b) - getActivityTimestampMs(a)
    })

    return sorted
  }, [activities, searchQuery, sortFilter, typeFilter])

  return { activities, visibleActivities }
}

export default function PublicActivityList({ userAddress }: PublicActivityListProps) {
  const t = useExtracted()
  const { searchQuery, setSearchQuery, typeFilter, setTypeFilter, sortFilter, setSortFilter } =
    usePublicActivityFilters()
  const loadMoreScopeKey = `${userAddress}:${searchQuery}:${typeFilter}:${sortFilter}`
  const site = useSiteIdentity()

  const { status, data, fetchNextPage, hasNextPage, isFetchingNextPage, refetch } = usePublicActivityQuery({
    userAddress,
    typeFilter,
    sortFilter,
  })

  const arcadeQuery = useQuery({
    queryKey: ['arcade-activity', userAddress],
    queryFn: async () => {
      if (!userAddress) return []
      const res = await fetch(`/api/arcade/activity?user=${encodeURIComponent(userAddress)}&limit=100`)
      if (!res.ok) return []
      const json = await res.json()
      const items = Array.isArray(json?.items) ? json.items : []
      const gameBySlug = new Map(ARCADE_GAMES.map((g) => [g.slug, g]))
      return items.map((row: any) => {
        const game = gameBySlug.get(row.gameSlug)
        const bet = Number(row.betCents) / 100
        const payout = Number(row.payoutCents) / 100
        return {
          id: `arcade:${row.id}`,
          type: 'TRADE',
          user: {
            id: row.user.id,
            username: row.user.username || row.user.address,
            address: row.user.address,
            image: row.user.image || '',
            created_at: row.createdAt,
          },
          side: 'buy',
          amount: bet.toFixed(2),
          price: '1',
          outcome: { index: 0, text: row.status === 'won' ? 'Ganho' : 'Perda' },
          market: {
            condition_id: undefined,
            title: game?.name ?? row.gameSlug,
            slug: row.gameSlug,
            icon_url: game?.cover ?? '',
            event: { slug: row.gameSlug, show_market_icons: true },
          },
          total_value: payout,
          created_at: row.createdAt,
          status: row.status,
        }
      })
    },
    enabled: Boolean(userAddress),
    staleTime: 1000 * 60,
  })

  const arcadeActivities = (arcadeQuery.data ?? []) as any[]

  const hasUserAddress = Boolean(userAddress)
  const { visibleActivities } = useVisibleActivities({ data, arcadeActivities, searchQuery, typeFilter, sortFilter })

  const { infiniteScrollError, isLoadingMore, loadMoreRef, loadMore } = useInfiniteLoadMore({
    loadMoreScopeKey,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    errorMessage: t('Failed to load more activity.'),
  })

  const isLoading = hasUserAddress && status === 'pending' && arcadeActivities.length === 0
  const hasError = hasUserAddress && status === 'error' && arcadeActivities.length === 0

  function handleExportCsv() {
    if (visibleActivities.length === 0) {
      return
    }

    const siteName = site.name
    const { csvContent, filename } = buildActivityCsv(visibleActivities as PublicActivityItem[], siteName)
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-3 pb-0">
      <PublicActivityFilters
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        typeFilter={typeFilter}
        onTypeChange={setTypeFilter}
        sortFilter={sortFilter}
        onSortChange={setSortFilter}
        onExport={handleExportCsv}
        disableExport={visibleActivities.length === 0}
      />

      <PublicActivityTable
        activities={visibleActivities}
        isLoading={isLoading}
        hasError={hasError}
        onRetry={() => refetch()}
        isFetchingNextPage={isFetchingNextPage}
        isLoadingMore={isLoadingMore}
        infiniteScrollError={infiniteScrollError}
        onRetryLoadMore={loadMore}
        loadMoreRef={loadMoreRef}
      />
    </div>
  )
}
