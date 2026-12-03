import type { Metadata } from 'next'

import { redirect } from 'next/navigation'

import WalletDepositForm from '@/app/[locale]/(platform)/wallet/_components/WalletDepositForm'
import { Link } from '@/i18n/navigation'
import { UserRepository } from '@/lib/db/queries/user'
import { formatBrlFromCents as formatBrl } from '@/lib/formatters'
import { getWalletBalanceCents, getWalletTransactions, getUserBetsWithEvent } from '@/lib/parimutuel'
import { listUserPixCharges } from '@/lib/pix'

export const metadata: Metadata = {
  title: 'Carteira',
}

const KIND_LABELS: Record<string, string> = {
  pix_deposit: 'Depósito Pix',
  bet: 'Aposta',
  payout: 'Prêmio',
  admin_credit: 'Crédito do admin',
  admin_debit: 'Débito do admin',
  arcade_bet: 'Aposta em jogo',
  arcade_win: 'Prêmio de jogo',
}

export default async function WalletPage() {
  const user = await UserRepository.getCurrentUser({ minimal: true })

  if (!user) {
    redirect('/login')
  }

  const [balanceCents, transactions, bets, pixCharges] = await Promise.all([
    getWalletBalanceCents(user.id),
    getWalletTransactions(user.id),
    getUserBetsWithEvent(user.id),
    listUserPixCharges(user.id),
  ])

  return (
    <div className="container grid gap-6 py-6">
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold">Carteira</h1>
        <p className="text-sm text-muted-foreground">Saldo disponível para apostar, em reais.</p>
      </div>

      <div className="grid gap-4 rounded-xl border bg-card p-5">
        <span className="text-sm font-medium text-muted-foreground">Saldo</span>
        <span className="text-3xl font-bold text-yes">{formatBrl(balanceCents)}</span>
        <WalletDepositForm />
      </div>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Minhas apostas</h2>
        {bets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma aposta registrada ainda.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Mercado</th>
                  <th className="px-3 py-2">Opção</th>
                  <th className="px-3 py-2">Valor</th>
                  <th className="px-3 py-2">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {bets.map((bet) => (
                  <tr key={bet.id} className="border-t">
                    <td className="px-3 py-2">
                      <Link className="font-medium hover:underline" href={`/event/${bet.event_slug}`}>
                        {bet.event_title}
                      </Link>
                      <div className="text-xs text-muted-foreground">{bet.market_title}</div>
                    </td>
                    <td className="px-3 py-2">{bet.outcome_text}</td>
                    <td className="px-3 py-2">{formatBrl(Number(bet.amount_cents))}</td>
                    <td className="px-3 py-2">
                      {bet.settled_at
                        ? Number(bet.payout_cents ?? 0) > 0
                          ? formatBrl(Number(bet.payout_cents))
                          : 'Não premiada'
                        : 'Em aberto'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Extrato</h2>
        {transactions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sem lançamentos.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {transactions.map((transaction) => (
              <li key={transaction.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <div className="font-medium">{KIND_LABELS[transaction.kind] ?? transaction.kind}</div>
                  <div className="text-xs text-muted-foreground">
                    {new Date(transaction.created_at).toLocaleString('pt-BR')}
                    {transaction.description ? ` · ${transaction.description}` : ''}
                  </div>
                </div>
                <span className={Number(transaction.amount_cents) >= 0 ? 'font-semibold text-yes' : 'font-semibold'}>
                  {Number(transaction.amount_cents) >= 0 ? '+' : '-'}
                  {formatBrl(Math.abs(Number(transaction.amount_cents)))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Depósitos Pix</h2>
        {pixCharges.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma solicitação de depósito.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {pixCharges.map((charge) => (
              <li key={charge.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <div className="font-medium">{formatBrl(Number(charge.amount_cents))}</div>
                  <div className="text-xs text-muted-foreground">
                    {new Date(charge.created_at).toLocaleString('pt-BR')}
                  </div>
                </div>
                <span className={charge.status === 'paid' ? 'font-semibold text-yes' : 'font-semibold text-amber-600'}>
                  {charge.status === 'paid' ? 'Confirmado' : 'Aguardando Pix'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
