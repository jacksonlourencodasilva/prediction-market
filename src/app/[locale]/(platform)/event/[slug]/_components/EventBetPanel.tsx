'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'

import type { ConditionPoolDetail, ParimutuelPosition } from '@/lib/parimutuel'
import type { Event, Market, Outcome } from '@/types'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { Link } from '@/i18n/navigation'
import { authClient } from '@/lib/auth-client'
import { formatBrlFromCents as formatBrl } from '@/lib/formatters'
import { cn } from '@/lib/utils'
import { useOrder } from '@/stores/useOrder'

const QUICK_AMOUNTS = [10, 25, 50, 100]

interface ConditionState {
  conditionId: string
  positions: ParimutuelPosition[]
  pool: ConditionPoolDetail | null
  balanceCents: number
}

interface EventBetPanelProps {
  event: Event
  initialMarket: Market | null
  initialOutcome: Outcome | null
  className?: string
}

function isMarketResolved(market: Market | null | undefined) {
  return Boolean(market?.is_resolved || market?.condition?.resolved)
}

/**
 * Mercado fechado aceita ver o resultado, mas não aceita novas apostas:
 * resolvido, desativado pelo admin ou com `end_time` já vencido.
 */
function isMarketClosed(market: Market | null | undefined) {
  if (!market || isMarketResolved(market) || !market.is_active) {
    return true
  }

  if (!market.end_time) {
    return false
  }

  const endTimestamp = Date.parse(market.end_time)

  return Number.isFinite(endTimestamp) && endTimestamp <= Date.now()
}

function resolveDefaultMarket(event: Event) {
  return (
    event.markets.find((market) => !isMarketClosed(market)) ??
    event.markets.find((market) => !isMarketResolved(market)) ??
    event.markets[0] ??
    null
  )
}

function resolveShare(outcome: Outcome, outcomeCount: number) {
  const price = Number(outcome.buy_price)

  if (Number.isFinite(price) && price >= 0) {
    return Math.min(1, price)
  }

  return outcomeCount > 0 ? 1 / outcomeCount : 0
}

export default function EventBetPanel({ event, initialMarket, initialOutcome, className }: EventBetPanelProps) {
  const router = useRouter()
  const { data: session } = authClient.useSession()
  const storeMarket = useOrder((state) => state.market)
  const storeOutcome = useOrder((state) => state.outcome)
  const setMarket = useOrder((state) => state.setMarket)
  const setOutcome = useOrder((state) => state.setOutcome)

  const market = useMemo(() => {
    const candidate = storeMarket && event.markets.find((item) => item.condition_id === storeMarket.condition_id)

    return candidate ?? initialMarket ?? resolveDefaultMarket(event)
  }, [event, initialMarket, storeMarket])

  const outcomes = useMemo(() => market?.outcomes ?? [], [market])

  const outcome = useMemo(() => {
    const candidate = storeOutcome && outcomes.find((item) => item.token_id === storeOutcome.token_id)

    return candidate ?? (initialOutcome && outcomes.find((item) => item.token_id === initialOutcome.token_id)) ?? outcomes[0] ?? null
  }, [initialOutcome, outcomes, storeOutcome])

  const [amount, setAmount] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [conditionState, setConditionState] = useState<ConditionState | null>(null)

  const conditionId = market?.condition_id ?? ''
  const isResolved = isMarketResolved(market)
  const isClosed = isMarketClosed(market)
  const isAuthenticated = Boolean(session?.user)
  const isStateFresh = isAuthenticated && conditionState?.conditionId === conditionId
  const positions = isStateFresh ? (conditionState?.positions ?? []) : []
  const pool = isStateFresh ? (conditionState?.pool ?? null) : null
  const balanceCents = isStateFresh ? (conditionState?.balanceCents ?? 0) : 0

  useEffect(() => {
    if (!conditionId || !isAuthenticated) {
      return
    }

    let cancelled = false

    async function loadConditionState() {
      try {
        const response = await fetch(`/api/bets?conditionId=${encodeURIComponent(conditionId)}`, { cache: 'no-store' })
        if (!response.ok) {
          return
        }
        const payload = (await response.json()) as {
          positions?: ParimutuelPosition[]
          pool?: ConditionPoolDetail
          balanceCents?: number
        }
        if (cancelled) {
          return
        }
        setConditionState({
          conditionId,
          positions: payload.positions ?? [],
          pool: payload.pool ?? null,
          balanceCents: payload.balanceCents ?? 0,
        })
      } catch {
        //
      }
    }

    void loadConditionState()

    return () => {
      cancelled = true
    }
  }, [conditionId, isAuthenticated])

  const shares = outcomes.map((item) => {
    const freshShare = pool?.outcomes.find((entry) => entry.token_id === item.token_id)?.share

    return typeof freshShare === 'number' ? freshShare : resolveShare(item, outcomes.length)
  })
  const amountValue = Number(amount.replace(',', '.'))
  const amountCents = Number.isFinite(amountValue) ? Math.round(amountValue * 100) : 0

  const poolByTokenId = useMemo(
    () => new Map((pool?.outcomes ?? []).map((item) => [item.token_id, item.pool_cents])),
    [pool],
  )
  const selectedPoolCents = outcome ? (poolByTokenId.get(outcome.token_id) ?? 0) : 0

  const potentialPayoutCents = useMemo(() => {
    if (!outcome || amountCents <= 0) {
      return 0
    }

    const totalCents = (pool?.total_cents ?? 0) + amountCents
    const winningPoolCents = selectedPoolCents + amountCents

    if (winningPoolCents <= 0) {
      return 0
    }

    return Math.floor((amountCents * totalCents) / winningPoolCents)
  }, [amountCents, outcome, pool, selectedPoolCents])

  const myPositions = positions.filter((position) => position.amount_cents > 0)

  async function handleBet() {
    if (!market || !outcome) {
      return
    }

    if (isClosed) {
      toast.error('As apostas deste mercado estão encerradas.')
      return
    }

    if (amountCents < 100) {
      toast.error('A aposta mínima é de R$ 1,00.')
      return
    }

    if (amountCents > balanceCents) {
      toast.error('Saldo insuficiente. Adicione saldo na carteira.')
      return
    }

    setIsSubmitting(true)

    try {
      const response = await fetch('/api/bets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          conditionId: market.condition_id,
          tokenId: outcome.token_id,
          amount: amountCents / 100,
        }),
      })
      const payload = (await response.json().catch(() => null)) as
        | { positions?: ParimutuelPosition[]; pool?: ConditionPoolDetail; balanceCents?: number; error?: string }
        | null

      if (!response.ok) {
        toast.error(payload?.error ?? 'Não foi possível registrar a aposta.')
        return
      }

      setConditionState({
        conditionId: market.condition_id,
        positions: payload?.positions ?? [],
        pool: payload?.pool ?? null,
        balanceCents: payload?.balanceCents ?? 0,
      })
      setAmount('')
      toast.success('Aposta registrada.')
      router.refresh()
    } catch {
      toast.error('Não foi possível registrar a aposta.')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!market) {
    return null
  }

  return (
    <Card className={cn('overflow-hidden', className)}>
      <CardContent className="grid gap-4 p-4">
        <div className="grid gap-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{market.question || market.title}</h2>
            {isResolved && <span className="text-xs font-semibold text-muted-foreground">Resolvido</span>}
          </div>
          <span className="text-xs text-muted-foreground">
            {pool ? `${formatBrl(pool.total_cents)} apostados no total` : 'Pool calculado por apostas'}
          </span>
        </div>

        <div className="grid gap-1.5">
          {outcomes.map((item, index) => {
            const isSelected = item.token_id === outcome?.token_id
            const share = shares[index] ?? 0

            return (
              <button
                key={item.token_id}
                type="button"
                disabled={isClosed}
                onClick={() => {
                  setMarket(market)
                  setOutcome(item)
                }}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors',
                  isSelected ? 'border-primary bg-primary/10' : 'hover:bg-accent/60',
                  isClosed && 'cursor-default opacity-80',
                )}
              >
                <span className="flex items-center gap-2">
                  {item.outcome_text}
                  {item.is_winning_outcome && <span className="text-xs text-yes">venceu</span>}
                </span>
                <span className="text-muted-foreground">{Math.round(share * 100)}%</span>
              </button>
            )
          })}
        </div>

        {!isResolved && isClosed && (
          <p className="text-xs font-medium text-muted-foreground">As apostas deste mercado estão encerradas.</p>
        )}

        {!isClosed && (
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="bet-amount">
                Valor da aposta (R$)
              </label>
              {isAuthenticated && (
                <span className="text-xs text-muted-foreground">Saldo: {formatBrl(balanceCents)}</span>
              )}
            </div>

            <Input
              id="bet-amount"
              type="number"
              inputMode="decimal"
              min="1"
              step="0.01"
              placeholder="0,00"
              value={amount}
              onChange={(changeEvent) => setAmount(changeEvent.target.value)}
            />

            <div className="grid grid-cols-4 gap-1.5">
              {QUICK_AMOUNTS.map((quickAmount) => (
                <Button
                  key={quickAmount}
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setAmount(String(quickAmount))}
                >
                  R${quickAmount}
                </Button>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Retorno se ganhar</span>
              <span className="font-semibold text-foreground">
                {potentialPayoutCents > 0 ? formatBrl(potentialPayoutCents) : '—'}
              </span>
            </div>

            {isAuthenticated ? (
              <Button type="button" disabled={isSubmitting || amountCents <= 0} onClick={() => void handleBet()}>
                {isSubmitting ? 'Apostando...' : `Apostar${outcome ? ` em ${outcome.outcome_text}` : ''}`}
              </Button>
            ) : (
              <Button type="button" nativeButton={false} render={<Link href="/login" />}>
                Entrar para apostar
              </Button>
            )}

            <p className="text-[11px] leading-snug text-muted-foreground">
              As odds são parimutuel: todo o valor apostado no mercado é dividido entre quem acertou a opção, na
              proporção do valor apostado.
            </p>
          </div>
        )}

        {myPositions.length > 0 && (
          <div className="grid gap-1 border-t pt-3">
            <span className="text-xs font-semibold text-muted-foreground">Minhas apostas neste mercado</span>
            {myPositions.map((position) => (
              <div key={position.token_id} className="flex items-center justify-between text-xs">
                <span>{position.outcome_text}</span>
                <span className="font-semibold">
                  {formatBrl(position.amount_cents)}
                  {position.payout_cents != null && ` → ${formatBrl(position.payout_cents)}`}
                </span>
              </div>
            ))}
          </div>
        )}

        {isResolved && (
          <span className="text-xs text-muted-foreground">
            {outcomes.find((item) => item.is_winning_outcome)?.outcome_text
              ? `Opção vencedora: ${outcomes.find((item) => item.is_winning_outcome)?.outcome_text}`
              : 'Mercado resolvido.'}
          </span>
        )}
      </CardContent>
    </Card>
  )
}
