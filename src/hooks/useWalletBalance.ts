import { useQuery } from '@tanstack/react-query'

export const WALLET_BALANCE_QUERY_KEY = 'wallet-balance'

export function useWalletBalance({ enabled = true }: { enabled?: boolean } = {}) {
  const query = useQuery({
    queryKey: [WALLET_BALANCE_QUERY_KEY],
    queryFn: async () => {
      const response = await fetch('/api/wallet', { cache: 'no-store' })
      if (!response.ok) {
        return { balanceCents: 0 }
      }

      return (await response.json()) as { balanceCents: number }
    },
    enabled,
    staleTime: 10_000,
  })

  return {
    balanceCents: query.data?.balanceCents ?? 0,
    isLoading: query.isLoading,
  }
}
