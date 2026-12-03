'use server'

import type { Route } from 'next'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

import { DEFAULT_LOCALE } from '@/i18n/locales'
import { getArcadeGame } from '@/lib/arcade/games'
import { localePath } from '@/lib/arcade/paths'
import { openArcadeRound } from '@/lib/arcade/rounds'
import { UserRepository } from '@/lib/db/queries/user'

function readString(formData: FormData, key: string) {
  const value = formData.get(key)
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Abre a rodada e manda o jogador para a partida.
 *
 * A aposta entra por POST (não fica no endereço) e a tela da partida é uma URL
 * sem o valor, que pode ser recarregada sem cobrar de novo.
 */
export async function startArcadeRoundAction(formData: FormData) {
  const slug = readString(formData, 'slug')
  const locale = readString(formData, 'locale') || DEFAULT_LOCALE
  const game = getArcadeGame(slug)

  if (!game) {
    redirect(localePath(locale, '/jogos') as Route)
  }

  const user = await UserRepository.getCurrentUser({ minimal: true })
  const isDemo = !user

  // No modo demo não há campo de aposta: a partida abre com a aposta mínima.
  const rawAmount = readString(formData, 'amount').replace(',', '.')
  const amount = Number(rawAmount)
  const betCents = rawAmount ? (Number.isFinite(amount) ? Math.round(amount * 100) : 0) : game.minBetCents

  const result = await openArcadeRound({ userId: user?.id ?? null, game, betCents })
  const back = localePath(locale, `/jogos/${slug}`)

  if (!result.ok) {
    redirect(`${back}?erro=${encodeURIComponent(result.error)}` as Route)
  }

  if (isDemo) {
    const cookieStore = await cookies()
    cookieStore.set('arcade_demo_round', result.roundId, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60,
    })
  }

  redirect(localePath(locale, `/jogos/${slug}/play`) as Route)
}
