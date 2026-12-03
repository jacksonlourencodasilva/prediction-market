import { and, desc, eq, sql } from 'drizzle-orm'

import { wallet_pix_charges, wallet_transactions } from '@/lib/db/schema/betting/tables'
import { db } from '@/lib/drizzle'

export function getPixKey() {
  return process.env.PIX_KEY?.trim() || ''
}

export function isPixConfigured() {
  return Boolean(getPixKey())
}

export async function createPixDeposit({ userId, amountCents }: { userId: string; amountCents: number }) {
  const [charge] = await db
    .insert(wallet_pix_charges)
    .values({
      user_id: userId,
      amount_cents: amountCents,
      status: 'pending',
      copy_paste: getPixKey() || null,
    })
    .returning()

  return charge ?? null
}

export async function listUserPixCharges(userId: string, limit = 10) {
  return await db
    .select()
    .from(wallet_pix_charges)
    .where(eq(wallet_pix_charges.user_id, userId))
    .orderBy(desc(wallet_pix_charges.created_at))
    .limit(limit)
}

export async function listPendingPixCharges() {
  return await db
    .select({
      id: wallet_pix_charges.id,
      amount_cents: wallet_pix_charges.amount_cents,
      status: wallet_pix_charges.status,
      created_at: wallet_pix_charges.created_at,
      user_id: wallet_pix_charges.user_id,
      user_email: sql<string>`(SELECT email FROM users WHERE id = ${wallet_pix_charges.user_id})`,
    })
    .from(wallet_pix_charges)
    .where(eq(wallet_pix_charges.status, 'pending'))
    .orderBy(desc(wallet_pix_charges.created_at))
}

export async function confirmPixCharge(chargeId: string) {
  return await db.transaction(async (tx) => {
    const [charge] = await tx
      .select()
      .from(wallet_pix_charges)
      .where(and(eq(wallet_pix_charges.id, chargeId), eq(wallet_pix_charges.status, 'pending')))
      .limit(1)

    if (!charge) {
      return false
    }

    await tx
      .update(wallet_pix_charges)
      .set({ status: 'paid', confirmed_at: new Date() })
      .where(eq(wallet_pix_charges.id, chargeId))

    await tx.insert(wallet_transactions).values({
      user_id: charge.user_id,
      amount_cents: Number(charge.amount_cents),
      kind: 'pix_deposit',
      reference: charge.id,
      description: 'Depósito via Pix',
    })

    return true
  })
}
