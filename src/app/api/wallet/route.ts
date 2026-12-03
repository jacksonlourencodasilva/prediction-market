import { NextResponse } from 'next/server'

import { UserRepository } from '@/lib/db/queries/user'
import { getWalletBalanceCents } from '@/lib/parimutuel'

export async function GET() {
  const user = await UserRepository.getCurrentUser({ minimal: true })

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const balanceCents = await getWalletBalanceCents(user.id)

  return NextResponse.json(
    { balanceCents },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
