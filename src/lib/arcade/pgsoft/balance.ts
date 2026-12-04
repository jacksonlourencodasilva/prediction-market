/**
 * Reescreve os campos de saldo de `GameInfo/Get` e `Spin`.
 *
 * GameInfo: `dt.bl` e `dt.ls.si.bl`.
 * Spin: `dt.si.blb` (antes), `dt.si.blab` (depois da aposta) e `dt.si.bl`
 * (depois do prêmio), recalculados a partir da carteira.
 */
function protocolAmount(cents: number) {
  return Number((cents / 100).toFixed(2))
}

export function rewriteBalancePayload(path: string, payload: unknown, balanceCents: number): boolean {
  if (!payload || typeof payload !== 'object') {
    return false
  }

  const body = payload as Record<string, any>
  const balance = protocolAmount(balanceCents)

  if (path.endsWith('GameInfo/Get')) {
    if (typeof body.dt?.bl !== 'number' || typeof body.dt?.ls?.si?.bl !== 'number') {
      return false
    }
    body.dt.bl = balance
    body.dt.ls.si.bl = balance

    return true
  }

  if (/(?:^|\/)(?:Spin|spin)$/.test(path)) {
    const spin = body.dt?.si
    const before = Number(spin?.blb)
    const afterBet = Number(spin?.blab)
    const after = Number(spin?.bl)
    if (![before, afterBet, after].every(Number.isFinite)) {
      return false
    }

    const stake = before - afterBet
    const win = after - afterBet
    spin.blb = balance
    spin.blab = protocolAmount(balanceCents - Math.round(stake * 100))
    spin.bl = protocolAmount(balanceCents - Math.round(stake * 100) + Math.round(win * 100))

    return true
  }

  return false
}
