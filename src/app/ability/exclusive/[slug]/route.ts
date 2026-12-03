import { NextResponse } from 'next/server'

import { DEFAULT_LOCALE } from '@/i18n/locales'
import { localePath } from '@/lib/arcade/paths'

/**
 * O motor do Angry Cash tem `/ability/exclusive/{slug}` gravado no bundle e
 * volta para lá ao terminar a partida. Não existe tela nesse caminho: a tela de
 * aposta é a do site, então o pedido é redirecionado para ela.
 */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const url = new URL(request.url)
  const target = new URL(localePath(DEFAULT_LOCALE, `/jogos/${slug}`), url.origin)

  const winAmount = url.searchParams.get('win_amount')
  if (winAmount !== null) {
    target.searchParams.set('win_amount', winAmount)
  }

  return NextResponse.redirect(target)
}
