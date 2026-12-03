'use client'

import { useActionState } from 'react'

import type { AdminActionState } from '@/app/[locale]/(platform)/admin/markets/actions'

import {
  addMarketsAction,
  cancelMarketAction,
  confirmPixAction,
  createEventAction,
  removeMarketAction,
  resolveMarketAction,
  updateEventAction,
  updateMarketAction,
} from '@/app/[locale]/(platform)/admin/markets/actions'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const initialState: AdminActionState = {}

function Feedback({ state }: { state: AdminActionState }) {
  if (state.error) {
    return <p className="text-sm font-medium text-destructive">{state.error}</p>
  }

  if (state.success) {
    return <p className="text-sm font-medium text-yes">{state.success}</p>
  }

  return null
}

export function CreateEventForm() {
  const [state, formAction, isPending] = useActionState(createEventAction, initialState)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Criar evento e mercados</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="event-title">Título do evento</Label>
            <Input id="event-title" name="title" required placeholder="Eleição 2026: quem ganha?" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="event-icon">URL do ícone (opcional)</Label>
              <Input id="event-icon" name="iconUrl" type="url" placeholder="https://..." />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="event-end">Data de encerramento (opcional)</Label>
              <Input id="event-end" name="endDate" type="date" />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="event-markets">Mercados (um por linha, Sim/Não)</Label>
            <textarea
              id="event-markets"
              name="markets"
              required
              rows={4}
              placeholder={'Candidato A vence?\nCandidato B vence?'}
              className="min-h-24 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>

          <Feedback state={state} />

          <Button type="submit" disabled={isPending}>
            {isPending ? 'Criando...' : 'Criar evento'}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

interface ResolveMarketFormProps {
  conditionId: string
  outcomes: Array<{ token_id: string; outcome_text: string }>
}

export function ResolveMarketForm({ conditionId, outcomes }: ResolveMarketFormProps) {
  const [state, formAction, isPending] = useActionState(resolveMarketAction, initialState)

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="conditionId" value={conditionId} />
      <select
        name="winningTokenId"
        required
        defaultValue=""
        className="h-8 rounded-md border bg-transparent px-2 text-sm outline-none focus-visible:border-ring"
      >
        <option value="" disabled>
          Opção vencedora
        </option>
        {outcomes.map((outcome) => (
          <option key={outcome.token_id} value={outcome.token_id}>
            {outcome.outcome_text}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" disabled={isPending}>
        {isPending ? 'Resolvendo...' : 'Resolver'}
      </Button>
      <Feedback state={state} />
    </form>
  )
}

export function CancelMarketForm({ conditionId }: { conditionId: string }) {
  const [state, formAction, isPending] = useActionState(cancelMarketAction, initialState)

  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted-foreground hover:underline">Cancelar mercado</summary>
      <form action={formAction} className="mt-2 grid gap-2">
        <input type="hidden" name="conditionId" value={conditionId} />
        <p className="text-muted-foreground">
          Encerra o mercado sem vencedor e devolve o valor apostado para a carteira de cada usuário.
        </p>
        <Button type="submit" size="sm" variant="secondary" disabled={isPending}>
          {isPending ? 'Cancelando...' : 'Cancelar e estornar'}
        </Button>
        <Feedback state={state} />
      </form>
    </details>
  )
}

interface UpdateEventFormProps {
  eventId: string
  title: string
  iconUrl: string | null
  endDate: string | null
}

export function UpdateEventForm({ eventId, title, iconUrl, endDate }: UpdateEventFormProps) {
  const [state, formAction, isPending] = useActionState(updateEventAction, initialState)

  return (
    <details className="text-xs">
      <summary className="w-fit cursor-pointer text-muted-foreground hover:underline">Editar evento</summary>
      <form action={formAction} className="mt-2 grid gap-3 rounded-lg border p-3">
        <input type="hidden" name="eventId" value={eventId} />
        <div className="grid gap-1">
          <Label htmlFor={`event-title-${eventId}`}>Título do evento</Label>
          <Input id={`event-title-${eventId}`} name="title" defaultValue={title} required />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1">
            <Label htmlFor={`event-icon-${eventId}`}>URL do ícone</Label>
            <Input
              id={`event-icon-${eventId}`}
              name="iconUrl"
              type="url"
              defaultValue={iconUrl ?? ''}
              placeholder="https://..."
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor={`event-end-${eventId}`}>Encerra em</Label>
            <Input id={`event-end-${eventId}`} name="endDate" type="date" defaultValue={endDate ?? ''} />
          </div>
        </div>

        <label className="flex items-center gap-2 text-muted-foreground">
          <input
            type="checkbox"
            name="applyEndDateToMarkets"
            defaultChecked
            className="size-4 rounded border accent-foreground"
          />
          Aplicar a data aos mercados abertos deste evento
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={isPending}>
            {isPending ? 'Salvando...' : 'Salvar evento'}
          </Button>
          <Feedback state={state} />
        </div>

        <p className="text-muted-foreground">
          Renomear não muda o endereço público do evento. Deixar a data em branco mantém tudo aberto até você resolver.
        </p>
      </form>
    </details>
  )
}

export function AddMarketsForm({ eventId }: { eventId: string }) {
  const [state, formAction, isPending] = useActionState(addMarketsAction, initialState)

  return (
    <details className="text-xs">
      <summary className="w-fit cursor-pointer text-muted-foreground hover:underline">Adicionar mercados</summary>
      <form action={formAction} className="mt-2 grid gap-3 rounded-lg border p-3">
        <input type="hidden" name="eventId" value={eventId} />
        <div className="grid gap-1">
          <Label htmlFor={`event-new-markets-${eventId}`}>Novos mercados (um por linha, Sim/Não)</Label>
          <textarea
            id={`event-new-markets-${eventId}`}
            name="markets"
            required
            rows={3}
            placeholder={'Time A vence?\nTime B vence?'}
            className="min-h-20 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" disabled={isPending}>
            {isPending ? 'Adicionando...' : 'Adicionar ao evento'}
          </Button>
          <Feedback state={state} />
        </div>

        <p className="text-muted-foreground">Cada linha cria um mercado com as opções Sim e Não, herdando a data de encerramento do evento.</p>
      </form>
    </details>
  )
}

export function RemoveMarketForm({ conditionId }: { conditionId: string }) {
  const [state, formAction, isPending] = useActionState(removeMarketAction, initialState)

  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted-foreground hover:underline">Remover mercado</summary>
      <form action={formAction} className="mt-2 grid gap-2">
        <input type="hidden" name="conditionId" value={conditionId} />
        <p className="max-w-xs text-muted-foreground">
          Apaga este mercado. Só funciona enquanto ele não tem apostas; se já tiver, cancele para estornar primeiro.
        </p>
        <Button type="submit" size="sm" variant="secondary" disabled={isPending}>
          {isPending ? 'Removendo...' : 'Remover'}
        </Button>
        <Feedback state={state} />
      </form>
    </details>
  )
}

interface UpdateMarketFormProps {
  conditionId: string
  question: string
  endDate: string | null
}

export function UpdateMarketForm({ conditionId, question, endDate }: UpdateMarketFormProps) {
  const [state, formAction, isPending] = useActionState(updateMarketAction, initialState)

  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted-foreground hover:underline">Editar mercado</summary>
      <form action={formAction} className="mt-2 grid gap-2 sm:grid-cols-[1fr_170px_auto] sm:items-end">
        <input type="hidden" name="conditionId" value={conditionId} />
        <div className="grid gap-1">
          <Label htmlFor={`market-question-${conditionId}`}>Pergunta</Label>
          <Input id={`market-question-${conditionId}`} name="question" defaultValue={question} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`market-end-${conditionId}`}>Encerra em</Label>
          <Input id={`market-end-${conditionId}`} name="endDate" type="date" defaultValue={endDate ?? ''} />
        </div>
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? 'Salvando...' : 'Salvar'}
        </Button>
        <p className="text-muted-foreground sm:col-span-3">
          Sem data de encerramento o mercado fica aberto até você resolver.
        </p>
        <div className="sm:col-span-3">
          <Feedback state={state} />
        </div>
      </form>
    </details>
  )
}

export function ConfirmPixButton({ chargeId }: { chargeId: string }) {
  const [state, formAction, isPending] = useActionState(confirmPixAction, initialState)

  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="chargeId" value={chargeId} />
      <Button type="submit" size="sm" variant="secondary" disabled={isPending}>
        {isPending ? 'Confirmando...' : 'Confirmar Pix'}
      </Button>
      <Feedback state={state} />
    </form>
  )
}
