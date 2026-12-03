/**
 * Força da senha para o formulário de login/cadastro.
 *
 * É só um indicador visual: não bloqueia envio. A regra mínima real continua
 * sendo o `minLength` de 8 do Better Auth.
 */

export interface PasswordStrength {
  /** 0 a 4; 0 é senha vazia/curtíssima. */
  score: number
  label: 'Fraca' | 'Média' | 'Boa' | 'Forte'
}

export function passwordStrength(password: string): PasswordStrength {
  if (!password) {
    return { score: 0, label: 'Fraca' }
  }

  let points = 0

  if (password.length >= 8) {
    points += 1
  }
  if (password.length >= 12) {
    points += 1
  }
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) {
    points += 1
  }
  if (/\d/.test(password)) {
    points += 1
  }
  if (/[^A-Za-z0-9]/.test(password)) {
    points += 1
  }

  const score = Math.min(4, points)

  if (score <= 1) {
    return { score, label: 'Fraca' }
  }
  if (score === 2) {
    return { score, label: 'Média' }
  }
  if (score === 3) {
    return { score, label: 'Boa' }
  }

  return { score, label: 'Forte' }
}
