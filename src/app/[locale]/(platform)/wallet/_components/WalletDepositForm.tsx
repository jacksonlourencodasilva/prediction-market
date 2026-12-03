'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'

export default function WalletDepositForm() {
  const router = useRouter()
  const [amount, setAmount] = useState('50')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [pixCopyPaste, setPixCopyPaste] = useState<string | null>(null)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSubmitting(true)
    setPixCopyPaste(null)

    try {
      const response = await fetch('/api/wallet/pix', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amount: Number(amount) }),
      })
      const payload = (await response.json().catch(() => null)) as
        | { charge?: { copy_paste?: string | null }; error?: string }
        | null

      if (!response.ok) {
        toast.error(payload?.error ?? 'Não foi possível solicitar o depósito.')
        return
      }

      setPixCopyPaste(payload?.charge?.copy_paste ?? null)
      toast.success('Depósito solicitado. Faça o Pix e aguarde a confirmação.')
      router.refresh()
    } catch {
      toast.error('Não foi possível solicitar o depósito.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="grid gap-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={handleSubmit}>
        <div className="grid gap-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="deposit-amount">
            Valor do depósito (R$)
          </label>
          <Input
            id="deposit-amount"
            type="number"
            min="1"
            step="0.01"
            className="w-40"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Solicitando...' : 'Depositar com Pix'}
        </Button>
      </form>

      {pixCopyPaste && (
        <div className="grid gap-1 rounded-lg border border-dashed p-3 text-sm">
          <span className="font-medium">Pague com a chave Pix:</span>
          <code className="break-all text-xs">{pixCopyPaste}</code>
          <span className="text-xs text-muted-foreground">
            O saldo é liberado após a confirmação do pagamento pelo administrador.
          </span>
        </div>
      )}
    </div>
  )
}
