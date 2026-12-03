'use client'

import { PencilIcon } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { formatBrlFromCents } from '@/lib/formatters'

import AdminUserBalanceDialog from './AdminUserBalanceDialog'

interface AdminUserBalanceCellProps {
  user: {
    id: string
    username: string
    email: string
    balance_cents: number
  }
  onSaved: () => void
}

export default function AdminUserBalanceCell({ user, onSaved }: AdminUserBalanceCellProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className="flex min-w-28 items-center justify-between gap-2">
      <span className="text-xs font-medium tabular-nums">{formatBrlFromCents(user.balance_cents)}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 text-muted-foreground hover:text-foreground"
        onClick={() => setOpen(true)}
      >
        <PencilIcon className="size-3.5" />
        <span className="sr-only">Ajustar saldo</span>
      </Button>

      {open ? (
        <AdminUserBalanceDialog open={open} onOpenChange={setOpen} user={user} onSaved={onSaved} />
      ) : null}
    </div>
  )
}
