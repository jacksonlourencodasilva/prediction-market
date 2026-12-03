import { NextResponse } from 'next/server'

import { UserRepository } from '@/lib/db/queries/user'
import { createPixDeposit, getPixKey, isPixConfigured } from '@/lib/pix'
import { isSameOriginRequest } from '@/lib/same-origin'

const MIN_DEPOSIT_CENTS = 100
const MAX_DEPOSIT_CENTS = 1_000_000_00

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Origem não autorizada.' }, { status: 403 })
  }

  const user = await UserRepository.getCurrentUser({ minimal: true })
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!isPixConfigured()) {
    return NextResponse.json(
      { error: 'Depósito Pix indisponível: configure a chave PIX_KEY no servidor.' },
      { status: 503 },
    )
  }

  const body = (await request.json().catch(() => null)) as { amount?: unknown } | null
  const amount = typeof body?.amount === 'number' ? body.amount : Number(body?.amount)
  const amountCents = Math.round(amount * 100)

  if (!Number.isFinite(amountCents) || amountCents < MIN_DEPOSIT_CENTS || amountCents > MAX_DEPOSIT_CENTS) {
    return NextResponse.json({ error: 'Informe um valor de depósito válido.' }, { status: 400 })
  }

  const charge = await createPixDeposit({ userId: user.id, amountCents })
  if (!charge) {
    return NextResponse.json({ error: 'Não foi possível criar a cobrança Pix.' }, { status: 500 })
  }

  return NextResponse.json({
    charge: {
      id: charge.id,
      amount_cents: Number(charge.amount_cents),
      status: charge.status,
      copy_paste: charge.copy_paste ?? getPixKey(),
    },
  })
}
