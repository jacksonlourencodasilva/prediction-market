import type { NextRequest } from 'next/server'

import createMiddleware from 'next-intl/middleware'
import { NextResponse } from 'next/server'

import { isAdminUser } from '@/lib/admin'
import { auth } from '@/lib/auth'

import { routing } from './i18n/routing'

const intlMiddleware = createMiddleware(routing)
const protectedPrefixes = ['/settings', '/portfolio', '/admin']
type Locale = (typeof routing.locales)[number]

function getLocaleFromPathname(pathname: string): Locale | null {
  for (const locale of routing.locales) {
    if (pathname === `/${locale}` || pathname.startsWith(`/${locale}/`)) {
      return locale
    }
  }
  return null
}

function resolveRequestLocale(pathnameLocale: Locale | null): Locale {
  return pathnameLocale ?? routing.defaultLocale
}

function stripLocale(pathname: string, locale: Locale | null) {
  if (!locale) {
    return pathname
  }
  const withoutLocale = pathname.slice(locale.length + 1)
  return withoutLocale.startsWith('/') ? withoutLocale : '/'
}

function withLocale(pathname: string, locale: Locale | null) {
  if (!locale || locale === routing.defaultLocale) {
    return pathname
  }
  return pathname === '/' ? `/${locale}` : `/${locale}${pathname}`
}

export default async function proxy(request: NextRequest) {
  const url = new URL(request.url)
  const pathnameLocale = getLocaleFromPathname(url.pathname)
  const pathname = stripLocale(url.pathname, pathnameLocale)
  const locale = resolveRequestLocale(pathnameLocale)

  // Esta instalação não tem posições onchain: o antigo portfólio de shares é
  // substituído pela carteira em reais, para não existirem duas mecânicas.
  if (pathname === '/portfolio' || pathname.startsWith('/portfolio/')) {
    return NextResponse.redirect(new URL(withLocale('/wallet', locale), request.url))
  }

  const isProtected = protectedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))

  if (!isProtected) {
    return intlMiddleware(request)
  }

  const session = await auth.api.getSession({
    headers: request.headers,
  })

  if (!session) {
    return NextResponse.redirect(new URL(withLocale('/', locale), request.url))
  }

  if (pathname.startsWith('/admin')) {
    if (!isAdminUser({ address: session.user?.name, email: session.user?.email })) {
      return NextResponse.redirect(new URL(withLocale('/', locale), request.url))
    }
  }

  return intlMiddleware(request)
}

export const config = {
  // `ability` fica de fora: são os motores dos jogos (arquivos e API), servidos
  // fora do locale. Passar pelo next-intl os reescreveria para /<locale>/ability.
  // O runtime da PG Soft (`pgsoft-*`, proxy de `web-api`/`game-api` e assets do
  // jogo) também é servido na raiz, sem locale.
  matcher: [
    '/((?!api|trpc|ability|_next|_vercel|web-api|game-api|what-is-my-ip|pgsoft-runtime|pgsoft-assets|loader|shared|.*\\..*).*)',
  ],
}
