import HomeInitialContent from '@/app/[locale]/(platform)/(home)/_components/HomeInitialContent'

// O layout público aguarda `io()` para montar a árvore em runtime; manter a rota
// bloqueante evita o aviso de "uncached data during prerendering or navigation".
export const instant = false

export default function HomePage() {
  return <HomeInitialContent />
}
