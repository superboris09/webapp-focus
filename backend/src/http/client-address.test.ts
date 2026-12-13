import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { canonicalIp, clientAddressFrom, readTrustProxyHops } from './client-address.js'

describe('client address', () => {
  it('ignores X-Forwarded-For unless trust proxy is enabled', () => {
    const ignored = clientAddressFrom({
      remoteAddress: '127.0.0.1',
      forwardedFor: '203.0.113.5, 198.51.100.9',
      trustProxyHops: 0,
    })
    assert.equal(ignored, '127.0.0.1')
    assert.equal(readTrustProxyHops({}), 0)
    assert.equal(readTrustProxyHops({ TRUST_PROXY: '' }), 0)
    assert.equal(readTrustProxyHops({ TRUST_PROXY: '0' }), 0)
    assert.equal(readTrustProxyHops({ TRUST_PROXY: 'false' }), 0)
    assert.equal(readTrustProxyHops({ TRUST_PROXY: 'off' }), 0)
  })

  it('uses the address added by the trusted proxy, not a spoofed left-most value', () => {
    assert.equal(readTrustProxyHops({ TRUST_PROXY: '1' }), 1)
    assert.equal(readTrustProxyHops({ TRUST_PROXY: 'true' }), 1)
    assert.equal(readTrustProxyHops({ TRUST_PROXY: 'on' }), 1)
    assert.equal(
      clientAddressFrom({
        remoteAddress: '127.0.0.1',
        forwardedFor: '9.9.9.9, 203.0.113.8',
        trustProxyHops: 1,
      }),
      '203.0.113.8',
    )
    assert.equal(
      clientAddressFrom({
        remoteAddress: '10.0.0.1',
        forwardedFor: '203.0.113.4, 198.51.100.2',
        trustProxyHops: 2,
      }),
      '203.0.113.4',
    )
    assert.equal(
      clientAddressFrom({
        remoteAddress: '127.0.0.1',
        forwardedFor: ['9.9.9.9', '203.0.113.8'],
        trustProxyHops: 1,
      }),
      '203.0.113.8',
    )
  })

  it('falls back to the socket address when the header is missing or not an address', () => {
    assert.equal(
      clientAddressFrom({
        remoteAddress: '::ffff:10.1.2.3',
        forwardedFor: undefined,
        trustProxyHops: 1,
      }),
      '10.1.2.3',
    )
    assert.equal(
      clientAddressFrom({
        remoteAddress: '127.0.0.1',
        forwardedFor: 'not-an-ip',
        trustProxyHops: 1,
      }),
      '127.0.0.1',
    )
    assert.equal(
      clientAddressFrom({
        remoteAddress: undefined,
        forwardedFor: undefined,
        trustProxyHops: 0,
      }),
      'unknown',
    )
  })

  it('rejects a TRUST_PROXY value that is not a hop count', () => {
    assert.throws(() => readTrustProxyHops({ TRUST_PROXY: 'yes-please' }), /TRUST_PROXY/)
    assert.throws(() => readTrustProxyHops({ TRUST_PROXY: '33' }), /TRUST_PROXY/)
  })

  it('writes one spelling for an address', () => {
    assert.equal(canonicalIp('127.000.000.001'), '127.0.0.1')
    assert.equal(canonicalIp('::ffff:127.0.0.1'), '127.0.0.1')
    assert.equal(canonicalIp('::FFFF:7f00:1'), '127.0.0.1')
    assert.equal(canonicalIp('[::1]'), '::1')
    assert.equal(canonicalIp('fe80::1%eth0'), 'fe80::1')
    assert.equal(canonicalIp('2001:0db8:0000:0000:0000:0000:0000:0001'), '2001:db8::1')
    assert.equal(canonicalIp('2001:db8::1'), '2001:db8::1')
    assert.equal(canonicalIp('::'), '::')
    assert.equal(canonicalIp('1::'), '1::')
    assert.equal(canonicalIp('0:0:0:0:0:0:0:1'), '::1')
    assert.equal(canonicalIp('999.1.1.1'), null)
    assert.equal(canonicalIp('1::2::3'), null)
    assert.equal(canonicalIp('not-an-ip'), null)
  })
})
