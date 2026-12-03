import { DEFAULT_LOCALE } from '@/i18n/locales'

/**
 * Caminho com prefixo de locale, no mesmo formato que o next-intl usa
 * (`as-needed`: o locale padrão vai sem prefixo).
 *
 * Serve para as URLs que não passam pelo `<Link>`: o `back` enviado ao motor do
 * jogo, o redirecionamento das rotas `/ability/**` e as respostas de erro da API.
 */
export function localePath(locale: string, path: string) {
  const normalized = path.startsWith('/') ? path : `/${path}`

  return locale === DEFAULT_LOCALE ? normalized : `/${locale}${normalized}`
}
