'use client'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useWalletBalance } from '@/hooks/useWalletBalance'
import { Link } from '@/i18n/navigation'
import { formatBrlFromCents } from '@/lib/formatters'
import { usePortfolioValueVisibility } from '@/stores/usePortfolioValueVisibility'

export default function HeaderWalletBalance() {
  const { balanceCents, isLoading } = useWalletBalance()
  const areValuesHidden = usePortfolioValueVisibility((state) => state.isHidden)

  return (
    <Button variant="ghost" size="headerBalance" nativeButton={false} render={<Link href="/wallet" />}>
      <div className="translate-y-px text-xs/tight font-medium text-muted-foreground">Saldo</div>
      <div className="-translate-y-px text-base/tight font-semibold text-yes">
        {isLoading ? <Skeleton className="h-5 w-12" /> : areValuesHidden ? '****' : formatBrlFromCents(balanceCents)}
      </div>
    </Button>
  )
}
