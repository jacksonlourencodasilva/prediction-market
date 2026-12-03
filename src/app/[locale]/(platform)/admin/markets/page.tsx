import type { Metadata } from 'next'

import { redirect as nextRedirect } from 'next/navigation'
import { getLocale } from 'next-intl/server'

import {
  AddMarketsForm,
  CancelMarketForm,
  ConfirmPixButton,
  CreateEventForm,
  RemoveMarketForm,
  ResolveMarketForm,
  UpdateEventForm,
  UpdateMarketForm,
} from '@/app/[locale]/(platform)/admin/markets/_components/AdminMarketForms'
import { Link, redirect } from '@/i18n/navigation'
import { isAdminUser } from '@/lib/admin'
import { UserRepository } from '@/lib/db/queries/user'
import { listAdminEvents, listAdminMarkets } from '@/lib/db/queries/market-admin'
import { formatBrlFromCents } from '@/lib/formatters'
import { listPendingPixCharges } from '@/lib/pix'

export const metadata: Metadata = {
  title: 'Admin · Mercados',
}

function toDateInputValue(value: Date | null) {
  if (!value) {
    return null
  }

  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')

  return `${value.getFullYear()}-${month}-${day}`
}

export default async function AdminMarketsPage() {
  const user = await UserRepository.getCurrentUser({ minimal: true })

  if (!user) {
    nextRedirect('/login')
  }

  if (!isAdminUser({ address: user.name, email: user.email })) {
    redirect({ href: '/', locale: await getLocale() })
  }

  const [markets, events, pendingPix] = await Promise.all([listAdminMarkets(), listAdminEvents(), listPendingPixCharges()])

  return (
    <div className="container grid gap-6 py-6">
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold">Admin · Mercados</h1>
        <p className="text-sm text-muted-foreground">
          Crie eventos com mercados Sim/Não, resolva resultados e acompanhe os depósitos Pix.
        </p>
        <p className="text-sm text-muted-foreground">
          Ajustes de saldo dos usuários ficam em{' '}
          <Link href="/admin/users" className="font-medium underline underline-offset-4">
            Admin · Usuários
          </Link>
          .
        </p>
      </div>

      <CreateEventForm />

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Depósitos Pix pendentes</h2>
        {pendingPix.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma cobrança pendente.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {pendingPix.map((charge) => (
              <li key={charge.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <div className="font-medium">{formatBrlFromCents(Number(charge.amount_cents))}</div>
                  <div className="text-xs text-muted-foreground">
                    {charge.user_email} · {new Date(charge.created_at).toLocaleString('pt-BR')}
                  </div>
                </div>
                <ConfirmPixButton chargeId={charge.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Mercados</h2>
        {markets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum mercado criado.</p>
        ) : (
          <div className="grid gap-2">
            {markets.map((market) => (
              <div key={market.condition_id} className="grid gap-2 rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link href={`/event/${market.event_slug}`} className="text-xs font-medium text-muted-foreground hover:underline">
                      {market.event_title}
                    </Link>
                    <div className="font-semibold">{market.title}</div>
                    <div className="text-xs text-muted-foreground">
                      Volume {formatBrlFromCents(Math.round(market.volume * 100))} ·{' '}
                      {market.is_resolved ? 'Resolvido' : market.is_active ? 'Aberto' : 'Fechado'}
                      {market.end_time
                        ? ` · encerra em ${market.end_time.toLocaleDateString('pt-BR')}`
                        : ' · sem data de encerramento'}
                    </div>
                  </div>

                  {!market.is_resolved && (
                    <div className="grid gap-2 justify-items-end">
                      <ResolveMarketForm conditionId={market.condition_id} outcomes={market.outcomes} />
                      <div className="flex flex-wrap items-start justify-end gap-4">
                        <UpdateMarketForm
                          conditionId={market.condition_id}
                          question={market.title}
                          endDate={toDateInputValue(market.end_time)}
                        />
                        <CancelMarketForm conditionId={market.condition_id} />
                        <RemoveMarketForm conditionId={market.condition_id} />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-semibold">Eventos</h2>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum evento criado.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {events.map((event) => (
              <li key={event.id} className="grid gap-2 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/event/${event.slug}`} className="font-medium hover:underline">
                    {event.title}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {event.market_count} mercado(s) · {event.status}
                    {event.end_date ? ` · encerra em ${event.end_date.toLocaleDateString('pt-BR')}` : ' · sem data'}
                  </span>
                </div>
                <UpdateEventForm
                  eventId={event.id}
                  title={event.title}
                  iconUrl={event.icon_url}
                  endDate={toDateInputValue(event.end_date)}
                />
                {event.status !== 'resolved' && <AddMarketsForm eventId={event.id} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
