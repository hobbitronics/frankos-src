require('./guard');
const test = require('node:test');
const assert = require('node:assert/strict');
const { isHttpUrl, isSafeInternalLink } = require('../lib/safe-links');

test('external activity is blocked by default', async () => {
  const net = require('node:net');
  const dns = require('node:dns');
  const dnsPromises = require('node:dns/promises');
  const { spawn } = require('node:child_process');
  const { chromium } = require('playwright');
  assert.throws(() => net.connect(80, 'example.com'), /External activity is disabled/);
  assert.throws(() => dns.resolve4('example.com', () => {}), /External activity is disabled/);
  assert.throws(() => dnsPromises.resolve4('example.com'), /External activity is disabled/);
  assert.throws(() => new dns.Resolver().resolve4('example.com', () => {}), /External activity is disabled/);
  assert.throws(() => spawn('not-a-real-command'), /External activity is disabled/);
  await assert.rejects(fetch('https://example.com'), /External activity is disabled/);
  await assert.rejects(chromium.launchPersistentContext('/unused'), /External activity is disabled/);
});

test('only accepts web URLs without embedded credentials', () => {
  assert.equal(isHttpUrl('https://example.com/product'), true);
  assert.equal(isHttpUrl('http://localhost:3000/page'), true);
  assert.equal(isHttpUrl('file:///etc/passwd'), false);
  assert.equal(isHttpUrl('ftp://example.com/file'), false);
  assert.equal(isHttpUrl('https://user:password@example.com/'), false);
});

test('only follows links on the same origin', () => {
  const current = 'https://example.com/article';
  assert.equal(isSafeInternalLink('https://example.com/other', '', current), true);
  assert.equal(isSafeInternalLink('http://example.com/other', '', current), false);
  assert.equal(isSafeInternalLink('https://example.com:8443/other', '', current), false);
  assert.equal(isSafeInternalLink('https://other.example.com/other', '', current), false);
  assert.equal(isSafeInternalLink('https://example.com/cart', '', current), false);
  assert.equal(isSafeInternalLink('https://example.com/%63art', '', current), false);
  assert.equal(isSafeInternalLink('https://example.com/shop%2Fcheckout', '', current), false);
  assert.equal(isSafeInternalLink('https://example.com/other?%75tm_source=test', '', current), false);
  assert.equal(isSafeInternalLink('https://example.com/%zz', '', current), false);
  assert.equal(isSafeInternalLink('https://example.com/other', 'sponsored', current), false);
});