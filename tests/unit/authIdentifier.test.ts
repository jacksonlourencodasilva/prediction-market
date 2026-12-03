import { describe, expect, it } from 'bun:test'

import { detectAuthIdentifier, formatBrazilianPhone, normalizeBrazilianPhone } from '@/lib/auth-identifier'
import { passwordStrength } from '@/lib/password-strength'

describe('authIdentifier', () => {
  it('detects and normalizes emails', () => {
    expect(detectAuthIdentifier('  Trader@Example.com ')).toEqual({
      kind: 'email',
      value: 'Trader@Example.com',
      email: 'trader@example.com',
    })
    expect(detectAuthIdentifier('trader@example').kind).toBe('invalid')
  })

  it('accepts brazilian phones with and without masks', () => {
    for (const raw of ['11999999999', '(11) 99999-9999', '+55 11 99999-9999', '5511999999999']) {
      expect(normalizeBrazilianPhone(raw)).toBe('5511999999999')
    }
  })

  it('rejects phones without a valid ddd or length', () => {
    expect(normalizeBrazilianPhone('999999999')).toBeNull()
    expect(normalizeBrazilianPhone('01999999999')).toBeNull()
    expect(normalizeBrazilianPhone('sem numero')).toBeNull()
    expect(normalizeBrazilianPhone('1199999999999')).toBeNull()
  })

  it('maps the same number to the same internal email', () => {
    const masked = detectAuthIdentifier('(11) 99999-9999')
    const plain = detectAuthIdentifier('11999999999')

    expect(masked.kind).toBe('phone')
    expect(plain.kind).toBe('phone')
    if (masked.kind === 'phone' && plain.kind === 'phone') {
      expect(masked.email).toBe(plain.email)
      expect(masked.email).toBe('5511999999999@phone.kuest.local')
      expect(masked.formatted).toBe('+55 (11) 99999-9999')
    }
  })

  it('formats landlines and mobiles', () => {
    expect(formatBrazilianPhone('551133334444')).toBe('+55 (11) 3333-4444')
    expect(formatBrazilianPhone('5511999998888')).toBe('+55 (11) 99999-8888')
  })
})

describe('passwordStrength', () => {
  it('scores empty, weak, medium and strong passwords', () => {
    expect(passwordStrength('')).toEqual({ score: 0, label: 'Fraca' })
    expect(passwordStrength('senhaforte')).toEqual({ score: 1, label: 'Fraca' })
    expect(passwordStrength('12345678')).toEqual({ score: 2, label: 'Média' })
    expect(passwordStrength('senhamuitolonga').label).toBe('Média')
    expect(passwordStrength('SenhaForte1!')).toEqual({ score: 4, label: 'Forte' })
  })
})
