import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { oauthProviderStatus, oauthRedirectUri, readOAuthConfig } from './oauth-config.js'
import { safeNextPath } from './next-path.js'
import { createPkcePair } from './oauth-providers.js'
import { suggestUsername, usernameCandidate } from './username-suggest.js'

describe('oauth config', () => {
  it('turns a provider on only when both secrets and a public base URL are set', () => {
    const local = readOAuthConfig({})
    assert.equal(local.publicBaseUrl, 'http://127.0.0.1:5173')
    assert.deepEqual(oauthProviderStatus(local), { google: false, facebook: false })

    const google = readOAuthConfig({
      PUBLIC_BASE_URL: 'https://focus.example/',
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
    })
    assert.equal(google.publicBaseUrl, 'https://focus.example')
    assert.deepEqual(oauthProviderStatus(google), { google: true, facebook: false })
    assert.equal(oauthRedirectUri(google, 'google'), 'https://focus.example/api/auth/google/callback')

    const production = readOAuthConfig({ NODE_ENV: 'production' })
    assert.equal(production.publicBaseUrl, '')
    assert.deepEqual(oauthProviderStatus(production), { google: false, facebook: false })
  })
})

describe('oauth helpers', () => {
  it('builds an S256 PKCE pair and a username suggestion', () => {
    const pair = createPkcePair()
    assert.match(pair.verifier, /^[A-Za-z0-9_-]{43}$/)
    assert.match(pair.challenge, /^[A-Za-z0-9_-]+$/)
    assert.notEqual(pair.verifier, pair.challenge)
    assert.equal(suggestUsername('Ada Lovelace', 'ada@example.com'), 'Ada_Lovelace')
    assert.equal(usernameCandidate('ada', 1), 'ada2')
    assert.equal(safeNextPath('https://evil.example'), '/timer')
    assert.equal(safeNextPath('/dashboard'), '/dashboard')
  })
})
