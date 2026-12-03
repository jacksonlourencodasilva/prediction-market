export interface SettleableBet {
  id: string
  token_id: string
  amount_cents: number | string
}

/**
 * Calcula o prêmio de cada aposta no modelo parimutuel: todo o pool é dividido
 * entre as apostas da opção vencedora, proporcionalmente ao valor apostado.
 *
 * O arredondamento (`Math.floor`) deixa alguns centavos sobrando; eles são
 * distribuídos entre os vencedores com maior stake, um centavo por vez, para
 * que o pool pago seja exatamente o pool apostado.
 *
 * Sem aposta na opção vencedora (`winningTokenId` vazio ou desconhecido) todo
 * mundo recebe o próprio valor de volta — é o estorno usado no cancelamento.
 */
export function computeBetPayouts(bets: SettleableBet[], winningTokenId: string) {
  const payouts = new Map<string, number>()
  const totalCents = bets.reduce((sum, bet) => sum + Number(bet.amount_cents), 0)
  const winningBets = winningTokenId ? bets.filter((bet) => bet.token_id === winningTokenId) : []
  const winningCents = winningBets.reduce((sum, bet) => sum + Number(bet.amount_cents), 0)

  let distributedCents = 0

  for (const bet of bets) {
    const stakeCents = Number(bet.amount_cents)
    let payoutCents = stakeCents

    if (winningCents > 0) {
      payoutCents = bet.token_id === winningTokenId ? Math.floor((stakeCents * totalCents) / winningCents) : 0
    }

    payouts.set(bet.id, payoutCents)
    distributedCents += payoutCents
  }

  let remainder = totalCents - distributedCents

  if (remainder > 0 && winningCents > 0) {
    const winnerIds = winningBets
      .slice()
      .sort((left, right) => Number(right.amount_cents) - Number(left.amount_cents))
      .map((bet) => bet.id)

    let cursor = 0

    while (remainder > 0 && winnerIds.length > 0) {
      const betId = winnerIds[cursor % winnerIds.length]!
      payouts.set(betId, (payouts.get(betId) ?? 0) + 1)
      remainder -= 1
      cursor += 1
    }
  }

  return { payouts, totalCents, winningCents }
}
