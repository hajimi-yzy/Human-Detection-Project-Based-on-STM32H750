import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_LOCAL_PORTAL_ADDRESS,
  normalizeLocalPortalAddress,
} from './localPortalAddress.js'

test('normalizes the supported robot portal host', () => {
  assert.equal(
    normalizeLocalPortalAddress('192.168.4.1:8081'),
    DEFAULT_LOCAL_PORTAL_ADDRESS,
  )
  assert.equal(
    normalizeLocalPortalAddress('http://192.168.4.1:8081/api'),
    'http://192.168.4.1:8081/api',
  )
})

test('rejects empty, credentialed, encrypted, and foreign hosts', () => {
  assert.throws(() => normalizeLocalPortalAddress(''), /请输入/)
  assert.throws(
    () => normalizeLocalPortalAddress('http://user:pass@192.168.4.1:8081'),
    /不能包含用户名或密码/,
  )
  assert.throws(
    () => normalizeLocalPortalAddress('https://192.168.4.1:8081'),
    /仅支持 HTTP/,
  )
  assert.throws(
    () => normalizeLocalPortalAddress('http://192.168.40.1:8081'),
    /192\.168\.4\.1/,
  )
})
