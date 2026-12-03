'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { InputError } from '@/components/ui/input-error'
import { Label } from '@/components/ui/label'
import { toast } from '@/components/ui/toast'
import { formatBrlFromCents } from '@/lib/formatters'

type BalanceMode = 'set' | 'add' | 'remove'

interface AdminUserBalanceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: {
    id: string
    username: string
    email: string
    balance_cents: number
  }
  onSaved: () => void
}

const MODE_LABELS: Record<BalanceMode, string> = {
  set: 'Definir saldo',
  add: 'Adicionar',
  remove: 'Remover',
}

export default function AdminUserBalanceDialog({ open, onOpenChange, user, onSaved }: AdminUserBalanceDialogProps) {
  // O diálogo só é montado quando aberto, então o estado inicial já nasce
  // refletindo o saldo atual do usuário.
  const [mode, setMode] = useState<BalanceMode>('set')
  const [amount, setAmount] = useState(() => (Number(user.balance_cents) / 100).toFixed(2))
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && isSaving) {
      return
    }

    onOpenChange(nextOpen)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const parsed = Number(amount.replace(',', '.'))
    const amountCents = Number.isFinite(parsed) ? Math.round(parsed * 100) : Number.NaN

    if (!Number.isFinite(amountCents) || amountCents < 0) {
      setError('Informe um valor válido, em reais.')
      return
    }

    if (mode !== 'set' && amountCents === 0) {
      setError('Informe um valor maior que zero.')
      return
    }

    setIsSaving(true)
    setError(null)

    try {
      const response = await fetch(`/admin/api/users/${user.id}/balance`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode, amountCents }),
      })
      const payload = (await response.json().catch(() => null)) as
        | { balanceCents?: number; error?: string }
        | null

      if (!response.ok || typeof payload?.balanceCents !== 'number') {
        setError(payload?.error ?? 'Não foi possível alterar o saldo.')
        return
      }

      const name = user.username || user.email || 'usuário'
      toast.success(`Saldo de ${name} atualizado para ${formatBrlFromCents(payload.balanceCents)}.`)
      onSaved()
      onOpenChange(false)
    } catch (requestError) {
      console.error('Failed to adjust user balance:', requestError)
      setError('Não foi possível alterar o saldo.')
    } finally {
      setIsSaving(false)
    }
  }

  const previewCents =
    mode === 'set'
      ? Number(amount.replace(',', '.')) * 100
      : mode === 'add'
        ? user.balance_cents + Number(amount.replace(',', '.')) * 100
        : user.balance_cents - Number(amount.replace(',', '.')) * 100

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form className="grid gap-4" onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Ajustar saldo</DialogTitle>
            <DialogDescription>
              {user.username || user.email || user.id} · saldo atual {formatBrlFromCents(user.balance_cents)}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`balance-mode-${user.id}`}>Operação</Label>
              <select
                id={`balance-mode-${user.id}`}
                value={mode}
                onChange={(event) => setMode(event.target.value as BalanceMode)}
                className="h-9 rounded-md border bg-transparent px-2 text-sm outline-none focus-visible:border-ring"
                disabled={isSaving}
              >
                {Object.entries(MODE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={`balance-amount-${user.id}`}>
                {mode === 'set' ? 'Novo saldo (R$)' : 'Valor (R$)'}
              </Label>
              <Input
                id={`balance-amount-${user.id}`}
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                disabled={isSaving}
              />
            </div>
          </div>

          {Number.isFinite(previewCents) && previewCents >= 0 ? (
            <p className="text-xs text-muted-foreground">
              Saldo após o ajuste: <span className="font-medium text-foreground">{formatBrlFromCents(previewCents)}</span>
            </p>
          ) : null}

          {error ? <InputError message={error} /> : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={isSaving}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
