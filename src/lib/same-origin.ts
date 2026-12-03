/**
 * Proteção simples contra CSRF nas rotas de mutação (POST).
 *
 * O navegador envia `Origin` em todo POST disparado por página; quando ele
 * aponta para outro host, a requisição é recusada. Sem `Origin`, aceitamos
 * apenas quando o próprio navegador sinaliza `Sec-Fetch-Site: same-origin`.
 *
 * O host efetivo vem do header `Host` (o que o cliente de fato pediu), e não
 * de `request.url`, que em alguns runtimes reflete o endereço de escuta (ex.:
 * bind em 0.0.0.0 em dev) em vez do origin do navegador — o que causava falsos
 * 403 ao jogar localmente.
 */
export function isSameOriginRequest(request: Request) {
  const requestHost =
    request.headers.get('host') ?? new URL(request.url).host

  const origin = request.headers.get('origin')

  if (origin) {
    try {
      return new URL(origin).host === requestHost
    } catch {
      return false
    }
  }

  return request.headers.get('sec-fetch-site') === 'same-origin'
}