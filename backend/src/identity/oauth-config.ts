export type OAuthProviderName = 'google' | 'facebook'

export type OAuthProviderSecrets = {
  clientId: string
  clientSecret: string
}

export type OAuthRuntimeConfig = {
  publicBaseUrl: string
  google: OAuthProviderSecrets | null
  facebook: OAuthProviderSecrets | null
}

export type OAuthProviderStatus = {
  google: boolean
  facebook: boolean
}

const LOCAL_DEFAULT_BASE = 'http://127.0.0.1:5173'

/**
 * Reads Google, Facebook, and the public site URL from the environment.
 * A provider is on only when both of its secrets and a usable public base URL are set.
 * Missing values leave that provider off. Username and password still work.
 */
export function readOAuthConfig(env: NodeJS.ProcessEnv = process.env): OAuthRuntimeConfig {
  const publicBaseUrl = readPublicBaseUrl(env)
  return {
    publicBaseUrl,
    google: readPair(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
    facebook: readPair(env.FACEBOOK_APP_ID, env.FACEBOOK_APP_SECRET),
  }
}

export function oauthProviderStatus(config: OAuthRuntimeConfig): OAuthProviderStatus {
  const ready = config.publicBaseUrl.length > 0
  return {
    google: ready && config.google !== null,
    facebook: ready && config.facebook !== null,
  }
}

export function oauthRedirectUri(config: OAuthRuntimeConfig, provider: OAuthProviderName): string {
  return `${config.publicBaseUrl}/api/auth/${provider}/callback`
}

export function oauthPublicUrl(config: OAuthRuntimeConfig, path: string): string {
  return `${config.publicBaseUrl}${path}`
}

function readPublicBaseUrl(env: NodeJS.ProcessEnv): string {
  const raw = env.PUBLIC_BASE_URL?.trim() || env.APP_PUBLIC_URL?.trim() || ''
  if (raw.length === 0) {
    if (env.NODE_ENV === 'production') return ''
    return LOCAL_DEFAULT_BASE
  }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return ''
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
  if (url.username || url.password) return ''
  if (url.search || url.hash) return ''
  const path = url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, '')
  return `${url.origin}${path}`
}

function readPair(id: string | undefined, secret: string | undefined): OAuthProviderSecrets | null {
  const clientId = id?.trim() ?? ''
  const clientSecret = secret?.trim() ?? ''
  if (clientId.length === 0 || clientSecret.length === 0) return null
  return { clientId, clientSecret }
}
