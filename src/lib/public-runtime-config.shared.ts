import { DEFAULT_LIFI_INTEGRATOR } from '@/lib/lifi-config.shared'
import { AMOY_CHAIN_ID, parseNetworkChainId, POLYGON_MAINNET_CHAIN_ID } from '@/lib/network'

export interface PublicRuntimeConfig {
  assetsUrl: string
  clobUrl: string
  commitSha: string
  communityUrl: string
  createMarketUrl: string
  dataUrl: string
  escrowUrl: string
  gammaUrl: string
  geoblockUrl: string
  isVercel: string
  lifiIntegrator: string
  notificationsUrl: string
  chainId: number
  polygonRpcUrl: string
  polymarketGammaUrl: string
  priceReferenceUrl: string
  relayerUrl: string
  reownAppKitProjectId: string
  sdkDownloadUrl: string
  sentryDsn: string
  subgraphsUrl: string
  siteUrl: string
  wsClobUrl: string
  wsLiveDataUrl: string
}

// Instância standalone: não existe nenhum serviço externo da Kuest para consumir.
// Todos os dados vêm do Postgres local, então as URLs ficam vazias e cada
// consumidor desliga suas consultas quando a base está em branco.
const NETWORK_SERVICE_URLS = {
  amoy: {
    clobUrl: '',
    communityUrl: '',
    dataUrl: '',
    gammaUrl: '',
    relayerUrl: '',
    subgraphsUrl: '',
    wsClobUrl: '',
    wsLiveDataUrl: '',
  },
  mainnet: {
    clobUrl: '',
    communityUrl: '',
    dataUrl: '',
    gammaUrl: '',
    relayerUrl: '',
    subgraphsUrl: '',
    wsClobUrl: '',
    wsLiveDataUrl: '',
  },
} as const

function getNetworkServiceUrls(chainId: number) {
  return chainId === POLYGON_MAINNET_CHAIN_ID ? NETWORK_SERVICE_URLS.mainnet : NETWORK_SERVICE_URLS.amoy
}

const DEFAULT_AMOY_SERVICE_URLS = getNetworkServiceUrls(AMOY_CHAIN_ID)

export const defaultPublicRuntimeConfig: PublicRuntimeConfig = {
  assetsUrl: '',
  clobUrl: DEFAULT_AMOY_SERVICE_URLS.clobUrl,
  commitSha: 'unknown',
  communityUrl: DEFAULT_AMOY_SERVICE_URLS.communityUrl,
  createMarketUrl: '',
  dataUrl: DEFAULT_AMOY_SERVICE_URLS.dataUrl,
  escrowUrl: '',
  gammaUrl: DEFAULT_AMOY_SERVICE_URLS.gammaUrl,
  geoblockUrl: '',
  isVercel: 'false',
  lifiIntegrator: DEFAULT_LIFI_INTEGRATOR,
  notificationsUrl: '',
  chainId: AMOY_CHAIN_ID,
  polygonRpcUrl: '',
  polymarketGammaUrl: '',
  priceReferenceUrl: '',
  relayerUrl: DEFAULT_AMOY_SERVICE_URLS.relayerUrl,
  reownAppKitProjectId: '',
  sdkDownloadUrl: '',
  sentryDsn: '',
  siteUrl: 'http://localhost:3000',
  subgraphsUrl: DEFAULT_AMOY_SERVICE_URLS.subgraphsUrl,
  wsClobUrl: DEFAULT_AMOY_SERVICE_URLS.wsClobUrl,
  wsLiveDataUrl: DEFAULT_AMOY_SERVICE_URLS.wsLiveDataUrl,
}

export function normalizePublicRuntimeEnvValue(value: string | undefined, fallback = '') {
  const normalized = value?.trim()
  return normalized && normalized.length > 0 ? normalized : fallback
}

export function isRetiredAssetHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.+$/, '')
  return host === 'irys.xyz' || host.endsWith('.irys.xyz')
}

export function normalizePublicAssetsUrl(value?: string): string {
  if (value?.trim()) {
    try {
      const url = new URL(value.trim())
      if (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        url.pathname === '/' &&
        !url.search &&
        !url.hash &&
        !isRetiredAssetHost(url.hostname)
      ) {
        return url.origin
      }
    } catch {
      // Invalid configuration cannot become a fetch destination.
    }
  }
  return defaultPublicRuntimeConfig.assetsUrl
}

export function resolvePublicRuntimeEnv(
  env: Readonly<Partial<NodeJS.ProcessEnv>>,
): Omit<PublicRuntimeConfig, 'commitSha' | 'siteUrl'> {
  const chainId = parseNetworkChainId(env.CHAIN_ID, defaultPublicRuntimeConfig.chainId)
  const networkServiceUrls = getNetworkServiceUrls(chainId)
  return {
    assetsUrl: normalizePublicAssetsUrl(env.ASSETS_URL),
    clobUrl: normalizePublicRuntimeEnvValue(env.CLOB_URL, networkServiceUrls.clobUrl),
    communityUrl: normalizePublicRuntimeEnvValue(env.COMMUNITY_URL, networkServiceUrls.communityUrl),
    createMarketUrl: normalizePublicRuntimeEnvValue(env.CREATE_MARKET_URL, defaultPublicRuntimeConfig.createMarketUrl),
    dataUrl: normalizePublicRuntimeEnvValue(env.DATA_URL, networkServiceUrls.dataUrl),
    escrowUrl: normalizePublicRuntimeEnvValue(env.ESCROW_URL, defaultPublicRuntimeConfig.escrowUrl),
    gammaUrl: normalizePublicRuntimeEnvValue(env.GAMMA_URL, networkServiceUrls.gammaUrl),
    geoblockUrl: normalizePublicRuntimeEnvValue(env.GEOBLOCK_URL, defaultPublicRuntimeConfig.geoblockUrl),
    isVercel: env.VERCEL_ENV ? 'true' : 'false',
    lifiIntegrator: DEFAULT_LIFI_INTEGRATOR,
    notificationsUrl: normalizePublicRuntimeEnvValue(
      env.NOTIFICATIONS_URL,
      defaultPublicRuntimeConfig.notificationsUrl,
    ),
    chainId,
    polygonRpcUrl: normalizePublicRuntimeEnvValue(env.POLYGON_RPC_URL),
    polymarketGammaUrl: normalizePublicRuntimeEnvValue(
      env.POLYMARKET_GAMMA_URL,
      defaultPublicRuntimeConfig.polymarketGammaUrl,
    ),
    priceReferenceUrl: normalizePublicRuntimeEnvValue(
      env.PRICE_REFERENCE_URL,
      defaultPublicRuntimeConfig.priceReferenceUrl,
    ),
    relayerUrl: normalizePublicRuntimeEnvValue(env.RELAYER_URL, networkServiceUrls.relayerUrl),
    reownAppKitProjectId: normalizePublicRuntimeEnvValue(env.REOWN_APPKIT_PROJECT_ID),
    sdkDownloadUrl: normalizePublicRuntimeEnvValue(env.SDK_DOWNLOAD_URL, defaultPublicRuntimeConfig.sdkDownloadUrl),
    sentryDsn: normalizePublicRuntimeEnvValue(env.SENTRY_DSN),
    subgraphsUrl: networkServiceUrls.subgraphsUrl,
    wsClobUrl: normalizePublicRuntimeEnvValue(env.WS_CLOB_URL, networkServiceUrls.wsClobUrl),
    wsLiveDataUrl: normalizePublicRuntimeEnvValue(env.WS_LIVE_DATA_URL, networkServiceUrls.wsLiveDataUrl),
  }
}
