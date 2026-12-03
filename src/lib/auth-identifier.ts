/**
 * Um único campo aceita e-mail ou telefone brasileiro.
 *
 * O Better Auth só autentica por e-mail, então o telefone vira um endereço
 * interno determinístico (`<55><ddd><numero>@phone.kuest.local`). Nada é
 * enviado para ele: serve apenas de chave única, e o mesmo número digitado
 * depois gera o mesmo endereço, então entrar por telefone continua funcionando.
 * Não há confirmação por e-mail nem por SMS.
 */

export const PHONE_EMAIL_DOMAIN = 'phone.kuest.local'

export type AuthIdentifier =
  | { kind: 'empty'; value: string }
  | { kind: 'email'; value: string; email: string }
  | { kind: 'phone'; value: string; digits: string; email: string; formatted: string }
  | { kind: 'invalid'; value: string }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** Devolve o telefone em dígitos com o país (`5511999999999`) ou null. */
export function normalizeBrazilianPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (!digits) {
    return null
  }

  // Aceita com ou sem o código do país.
  const local
    = digits.startsWith('55') && (digits.length === 12 || digits.length === 13) ? digits.slice(2) : digits

  if (local.length !== 10 && local.length !== 11) {
    return null
  }

  const ddd = Number(local.slice(0, 2))
  if (!Number.isInteger(ddd) || ddd < 11 || ddd > 99) {
    return null
  }

  // Nenhum número brasileiro começa em 0 ou 1 depois do DDD.
  const firstSubscriberDigit = local[2]
  if (firstSubscriberDigit === '0' || firstSubscriberDigit === '1') {
    return null
  }

  return `55${local}`
}

export function formatBrazilianPhone(digits: string): string {
  const local = digits.replace(/\D/g, '').replace(/^55/, '')
  if (local.length < 10) {
    return digits
  }

  const ddd = local.slice(0, 2)
  const subscriber = local.slice(2)
  const head = subscriber.slice(0, subscriber.length - 4)
  const tail = subscriber.slice(-4)

  return `+55 (${ddd}) ${head}-${tail}`
}

export function phoneEmail(digits: string): string {
  return `${digits}@${PHONE_EMAIL_DOMAIN}`
}

export function isPhoneEmail(email?: string | null): boolean {
  const raw = email?.trim().toLowerCase() ?? ''
  if (!raw) {
    return false
  }

  const [local, domain, ...extraParts] = raw.split('@')
  return Boolean(
    local && domain === PHONE_EMAIL_DOMAIN && extraParts.length === 0 && /^\d{12,13}$/.test(local),
  )
}

export function detectAuthIdentifier(raw: string): AuthIdentifier {
  const value = raw.trim()

  if (!value) {
    return { kind: 'empty', value }
  }

  if (value.includes('@')) {
    const email = value.toLowerCase()
    return EMAIL_PATTERN.test(email) ? { kind: 'email', value, email } : { kind: 'invalid', value }
  }

  const digits = normalizeBrazilianPhone(value)
  if (!digits) {
    return { kind: 'invalid', value }
  }

  return {
    kind: 'phone',
    value,
    digits,
    email: phoneEmail(digits),
    formatted: formatBrazilianPhone(digits),
  }
}
