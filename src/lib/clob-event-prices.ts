import { getParimutuelPricesByTokenId } from '@/lib/parimutuel'

export interface OutcomePrices {
  buy?: number
  sell?: number
}

export const EVENT_PRICES_TIMEOUT_MS = 2_000

export function isPrerenderAbortError(error: unknown) {
  if (!error || typeof error !== 'object') {
    return false
  }

  const record = error as { digest?: string; name?: string; code?: string; message?: string }

  if (record.digest === 'HANGING_PROMISE_REJECTION') {
    return true
  }

  if (record.name === 'AbortError' || record.code === 'UND_ERR_ABORTED') {
    return true
  }

  if (typeof record.message === 'string' && record.message.includes('fetch() rejects when the prerender is complete')) {
    return true
  }

  return false
}

/**
 * A fonte de preço do site é o pool parimutuel: cada opção vale a fatia do total
 * apostado nela. Compra e venda usam o mesmo preço porque não há order book.
 */
export async function fetchOutcomePrices(tokenIds: string[]): Promise<Map<string, OutcomePrices>> {
  const uniqueTokenIds = Array.from(new Set(tokenIds.filter(Boolean)))

  if (uniqueTokenIds.length === 0) {
    return new Map()
  }

  const prices = await getParimutuelPricesByTokenId(uniqueTokenIds)
  const priceMap = new Map<string, OutcomePrices>()

  for (const [tokenId, price] of prices) {
    priceMap.set(tokenId, { buy: price, sell: price })
  }

  return priceMap
}
