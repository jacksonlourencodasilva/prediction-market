import { proxyPgsoftRequest } from '@/lib/arcade/pgsoft/api-proxy'

export async function GET(request: Request) {
  return proxyPgsoftRequest(request, 'what-is-my-ip')
}
