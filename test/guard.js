const Module = require('node:module');
const net = require('node:net');
const dgram = require('node:dgram');
const dns = require('node:dns');
const dnsPromises = require('node:dns/promises');
const childProcess = require('node:child_process');

function forbidden() {
  throw new Error('External activity is disabled during tests');
}

net.Socket.prototype.connect = forbidden;
dgram.Socket.prototype.connect = forbidden;
dgram.Socket.prototype.send = forbidden;
for (const api of [dns, dnsPromises, dns.Resolver.prototype, dnsPromises.Resolver.prototype]) {
  for (const name of Object.getOwnPropertyNames(api)) {
    if (name === 'lookup' || name === 'lookupService' || name === 'reverse' || name.startsWith('resolve')) api[name] = forbidden;
  }
}
for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) childProcess[name] = forbidden;
globalThis.fetch = async () => forbidden();

const browser = {
  launch: async () => forbidden(),
  launchPersistentContext: async () => forbidden(),
  connect: async () => forbidden(),
  connectOverCDP: async () => forbidden(),
};
const playwright = {
  chromium: browser,
  firefox: browser,
  webkit: browser,
  devices: new Proxy({}, { get: () => ({}) }),
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'playwright' || request === 'playwright-core') return playwright;
  return originalLoad.call(this, request, parent, isMain);
};