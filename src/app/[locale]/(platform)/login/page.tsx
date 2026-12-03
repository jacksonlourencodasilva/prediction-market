import type { Metadata } from 'next'

import LoginForm from '@/app/[locale]/(platform)/login/_components/LoginForm'

export const metadata: Metadata = {
  title: 'Entrar',
}

export default function LoginPage() {
  return (
    <div className="container flex min-h-[70vh] items-center justify-center py-10">
      <LoginForm />
    </div>
  )
}
