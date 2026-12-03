import type { MarketTokenTarget } from '@/app/[locale]/(platform)/event/[slug]/_hooks/useEventPriceHistory'

export interface MarketQuote {
  bid: number | null
  ask: number | null
  mid: number | null
}

export type MarketQuotesByMarket = Record<string, MarketQuote>

interface UseEventMarketQuotesOptions {
  enabled?: boolean
  refetchIntervalMs?: number | false
}

const EMPTY_QUOTES: MarketQuotesByMarket = {}

/**
 * Não existe order book neste site: o preço de cada opção é a fatia do pool
 * parimutuel, que já chega do servidor em `market.price` / `outcome.buy_price`.
 * O hook é mantido para os componentes originais caírem nesses preços, sem
 * consultar nenhuma API externa de cotações.
 */
export function useEventMarketQuotes(
  targets: MarketTokenTarget[],
  options: UseEventMarketQuotesOptions = {},
): MarketQuotesByMarket {
  void targets
  void options

  return EMPTY_QUOTES
}
