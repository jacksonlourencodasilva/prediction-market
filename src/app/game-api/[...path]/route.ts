import { proxyPgsoftRequest } from '@/lib/arcade/pgsoft/api-proxy'

async function handle(request: Request, params: Promise<{ path: string[] }>) {
  const { path } = await params

  return proxyPgsoftRequest(request, `game-api/${path.join('/')}`)
}

export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return handle(request, context.params)
}

export async function POST(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return handle(request, context.params)
}

export async function HEAD(request: Request, context: { params: Promise<{ path: string[] }> }) {
  return handle(request, context.params)
}
