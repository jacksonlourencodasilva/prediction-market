'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { headers } from 'next/headers'

import { isAdminUser } from '@/lib/admin'
import { auth } from '@/lib/auth'
import { cacheTags } from '@/lib/cache-tags'
import {
  addAdminMarketsToEvent,
  cancelAdminMarket,
  createAdminEvent,
  removeAdminMarket,
  resolveAdminMarket,
  updateAdminEvent,
  updateAdminMarket,
} from '@/lib/db/queries/market-admin'
import { confirmPixCharge } from '@/lib/pix'

export interface AdminActionState {
  error?: string
  success?: string
}

async function requireAdmin() {
  const session = await auth.api.getSession({ headers: await headers() })

  if (!session?.user || !isAdminUser({ address: session.user.name, email: session.user.email })) {
    throw new Error('Acesso restrito ao administrador.')
  }

  return session.user
}

function readString(formData: FormData, key: string) {
  const value = formData.get(key)
  return typeof value === 'string' ? value.trim() : ''
}

export async function createEventAction(_prevState: AdminActionState, formData: FormData): Promise<AdminActionState> {
  try {
    await requireAdmin()

    const title = readString(formData, 'title')
    const iconUrl = readString(formData, 'iconUrl')
    const endDate = readString(formData, 'endDate')
    const markets = readString(formData, 'markets')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)

    const result = await createAdminEvent({
      title,
      iconUrl,
      endDate: endDate || null,
      markets,
    })

    revalidateTag(cacheTags.eventsList, { expire: 0 })
    revalidatePath('/')
    revalidatePath('/admin/markets')

    return { success: `Evento criado: /event/${result.eventSlug}` }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não foi possível criar o evento.' }
  }
}

export async function resolveMarketAction(_prevState: AdminActionState, formData: FormData): Promise<AdminActionState> {
  try {
    await requireAdmin()

    const conditionId = readString(formData, 'conditionId')
    const winningTokenId = readString(formData, 'winningTokenId')

    const settlement = await resolveAdminMarket({ conditionId, winningTokenId })

    revalidateTag(cacheTags.eventsList, { expire: 0 })
    revalidatePath('/')
    revalidatePath('/admin/markets')
    revalidatePath('/wallet')

    return {
      success: `Mercado resolvido. ${settlement.payouts} aposta(s) premiada(s), pool de R$ ${(
        settlement.totalCents / 100
      ).toFixed(2)}.`,
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não foi possível resolver o mercado.' }
  }
}

export async function cancelMarketAction(_prevState: AdminActionState, formData: FormData): Promise<AdminActionState> {
  try {
    await requireAdmin()

    const conditionId = readString(formData, 'conditionId')
    const settlement = await cancelAdminMarket({ conditionId })

    revalidateTag(cacheTags.eventsList, { expire: 0 })
    revalidatePath('/')
    revalidatePath('/admin/markets')
    revalidatePath('/wallet')

    return {
      success: `Mercado cancelado. R$ ${(settlement.totalCents / 100).toFixed(2)} estornados em ${settlement.totalCents > 0 ? 'apostas' : 'nenhuma aposta'}.`,
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não foi possível cancelar o mercado.' }
  }
}

export async function updateMarketAction(_prevState: AdminActionState, formData: FormData): Promise<AdminActionState> {
  try {
    await requireAdmin()

    const conditionId = readString(formData, 'conditionId')
    const question = readString(formData, 'question')
    const endDate = readString(formData, 'endDate')

    await updateAdminMarket({ conditionId, question, endDate })

    revalidateTag(cacheTags.eventsList, { expire: 0 })
    revalidatePath('/')
    revalidatePath('/admin/markets')

    return { success: 'Mercado atualizado.' }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não foi possível atualizar o mercado.' }
  }
}

export async function updateEventAction(_prevState: AdminActionState, formData: FormData): Promise<AdminActionState> {
  try {
    await requireAdmin()

    const eventId = readString(formData, 'eventId')
    const title = readString(formData, 'title')
    const iconUrl = readString(formData, 'iconUrl')
    const endDate = readString(formData, 'endDate')
    const applyEndDateToMarkets = formData.get('applyEndDateToMarkets') === 'on'

    const result = await updateAdminEvent({
      id: eventId,
      title,
      iconUrl,
      endDate,
      applyEndDateToMarkets,
    })

    revalidateTag(cacheTags.eventsList, { expire: 0 })
    revalidatePath('/')
    revalidatePath('/admin/markets')

    const marketsNote =
      applyEndDateToMarkets && result.updatedMarkets > 0
        ? ` ${result.updatedMarkets} mercado(s) tiveram a data atualizada.`
        : ''

    return { success: `Evento atualizado.${marketsNote}` }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não foi possível atualizar o evento.' }
  }
}

export async function addMarketsAction(_prevState: AdminActionState, formData: FormData): Promise<AdminActionState> {
  try {
    await requireAdmin()

    const eventId = readString(formData, 'eventId')
    const questions = readString(formData, 'markets')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)

    const result = await addAdminMarketsToEvent({ eventId, questions })

    revalidateTag(cacheTags.eventsList, { expire: 0 })
    revalidatePath('/')
    revalidatePath('/admin/markets')

    return { success: `${result.added} mercado(s) adicionado(s) ao evento.` }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não foi possível adicionar os mercados.' }
  }
}

export async function removeMarketAction(_prevState: AdminActionState, formData: FormData): Promise<AdminActionState> {
  try {
    await requireAdmin()

    const conditionId = readString(formData, 'conditionId')
    await removeAdminMarket({ conditionId })

    revalidateTag(cacheTags.eventsList, { expire: 0 })
    revalidatePath('/')
    revalidatePath('/admin/markets')

    return { success: 'Mercado removido.' }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não foi possível remover o mercado.' }
  }
}

export async function confirmPixAction(_prevState: AdminActionState, formData: FormData): Promise<AdminActionState> {
  try {
    await requireAdmin()

    const chargeId = readString(formData, 'chargeId')
    const confirmed = await confirmPixCharge(chargeId)

    revalidatePath('/admin/markets')

    return confirmed ? { success: 'Depósito Pix confirmado e creditado.' } : { error: 'Cobrança não encontrada.' }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não foi possível confirmar o Pix.' }
  }
}
