'use client'

import { useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useRouter } from '@/i18n/navigation'
import { detectAuthIdentifier } from '@/lib/auth-identifier'
import { authClient } from '@/lib/auth-client'
import { passwordStrength } from '@/lib/password-strength'
import { cn } from '@/lib/utils'

type LoginMode = 'sign-in' | 'sign-up'

function strengthBarClass(score: number, level: number) {
  if (score < level) {
    return 'bg-muted'
  }
  if (score <= 1) {
    return 'bg-destructive'
  }
  if (score === 2) {
    return 'bg-amber-500'
  }

  return 'bg-yes'
}

export default function LoginForm() {
  const router = useRouter()
  const [mode, setMode] = useState<LoginMode>('sign-in')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const detected = useMemo(() => detectAuthIdentifier(identifier), [identifier])
  const strength = useMemo(() => passwordStrength(password), [password])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (detected.kind !== 'email' && detected.kind !== 'phone') {
      return
    }

    setIsSubmitting(true)

    try {
      const result
        = mode === 'sign-in'
          ? await authClient.signIn.email({ email: detected.email, password })
          : await authClient.signUp.email({
              email: detected.email,
              password,
              name: detected.kind === 'phone' ? detected.formatted : detected.email,
            })

      if (result.error) {
        setError(
          mode === 'sign-in'
            ? 'E-mail/telefone ou senha inválidos.'
            : 'Não foi possível criar a conta. Verifique os dados e tente novamente.',
        )
        return
      }

      router.replace('/')
      router.refresh()
    } catch {
      setError('Não foi possível concluir a operação. Tente novamente.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Card className="w-full max-w-sm gap-0 overflow-hidden">
      <CardHeader className="border-b bg-muted/40 px-6 py-5">
        <CardTitle className="text-lg">{mode === 'sign-in' ? 'Entrar' : 'Criar conta'}</CardTitle>
        <CardDescription>
          {mode === 'sign-in' ? 'Use seu e-mail ou telefone.' : 'Sem confirmação por e-mail ou SMS.'}
        </CardDescription>
      </CardHeader>

      <CardContent className="grid gap-5 px-6 py-5">
        <form className="grid gap-4" onSubmit={handleSubmit}>
          <div className="grid gap-2">
            <Label htmlFor="login-identifier">E-mail ou telefone</Label>
            <Input
              id="login-identifier"
              type="text"
              inputMode={detected.kind === 'phone' ? 'tel' : 'email'}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              aria-invalid={detected.kind === 'invalid'}
              value={identifier}
              placeholder="E-mail ou (11) 99999-9999"
              onChange={(event) => {
                setIdentifier(event.target.value)
                setError(null)
              }}
            />
            <p
              className={cn(
                'min-h-4 text-xs',
                detected.kind === 'invalid' ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {detected.kind === 'phone' && `Telefone ${detected.formatted}`}
              {detected.kind === 'email' && 'E-mail'}
              {detected.kind === 'invalid' && 'Informe um e-mail ou telefone com DDD.'}
            </p>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="login-password">Senha</Label>
            <Input
              id="login-password"
              type="password"
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              minLength={8}
              required
              value={password}
              onChange={(event) => {
                setPassword(event.target.value)
                setError(null)
              }}
            />
            <div className="grid gap-1.5">
              <div className="flex gap-1" aria-hidden>
                {[1, 2, 3, 4].map((level) => (
                  <span
                    key={level}
                    className={cn('h-1.5 flex-1 rounded-full transition-colors', strengthBarClass(strength.score, level))}
                  />
                ))}
              </div>
              <p className="min-h-4 text-xs text-muted-foreground" role="status">
                {password.length > 0 ? `Senha ${strength.label.toLowerCase()}` : 'Força da senha'}
              </p>
            </div>
          </div>

          {error && (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <Button type="submit" className="h-10 w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Enviando...' : mode === 'sign-in' ? 'Entrar' : 'Criar conta'}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          {mode === 'sign-in' ? 'Ainda não tem conta?' : 'Já tem conta?'}{' '}
          <button
            type="button"
            className="font-semibold text-foreground underline underline-offset-4 hover:text-primary"
            onClick={() => {
              setMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')
              setError(null)
            }}
          >
            {mode === 'sign-in' ? 'Criar conta' : 'Entrar'}
          </button>
        </p>
      </CardContent>
    </Card>
  )
}
