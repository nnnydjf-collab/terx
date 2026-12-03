'use strict';
// Local-only workload simulator. It uses an in-memory Firebase-compatible HTTP stub,
// synthetic accounts and synthetic order history. It never connects to production data.
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { performance } = require('node:perf_hooks');

const PROJECT = path.resolve(__dirname, '..');
const USER_COUNT = Number(process.env.SADA_LOAD_USERS || 4000);
const ORDERS_PER_USER = Number(process.env.SADA_LOAD_ORDERS_PER_USER || 10);
const CONCURRENCY = Number(process.env.SADA_LOAD_CONCURRENCY || 100);
const SESSION_SECRET = 'local-only-stress-secret-not-for-production-' + 'x'.repeat(32);
const users = Object.create(null);
const orders = Object.create(null);
const ordersByUser = new Map();
const root = {
  users,
  orders,
  services: {
    '5010': { id: '5010', name: 'Synthetic Load Service', groups: ['قسم اختبار الحمل'], categories: ['قسم اختبار الحمل'], providerId: 'mock', providerServiceId: '1', enabled: true, active: true, rate: 0.1, rateUsd: 0.1, sellingUsd: 0.15 },
    'dead-standard': { id: 'dead-standard', name: 'Deleted Fixture Service', groups: ['قسم محذوف'], categories: ['قسم محذوف'], enabled: true, active: true }
  },
  categoryMeta: {
    load_section: { name: 'قسم اختبار الحمل', platforms: ['all'], serviceKeys: ['5010'] },
    load_section_duplicate: { name: 'قسم_اختبار_الحمل_', platforms: ['Instagram'], serviceKeys: ['5010'] },
    deleted_meta: { name: 'قسم محذوف', platforms: ['Instagram'], serviceKeys: ['dead-standard', 'dead-free'] }
  },
  providerServices: {},
  adminFreeServices: {
    'dead-free': { id: 'dead-free', name: 'Deleted Free Fixture', groups: ['قسم محذوف'], adminFreeService: true, enabled: true },
    'live-free': { id: 'live-free', name: 'Live Free Fixture', groups: ['قسم اختبار الحمل'], adminFreeService: true, enabled: true }
  },
  settings: {
    svcsVersion: 'synthetic-load-v1',
    catalogDeletedSections: { deleted_old: { name: 'قسم محذوف', normalizedName: 'قسممحذوف', metaKeys: ['deleted_meta'], deletedServiceKeys: ['dead-standard', 'dead-free', 'dead-manual'] } },
    catalogOrder: { categories: ['قسم محذوف', 'قسم_اختبار_الحمل_'], services: { deleted_meta: ['dead-standard', 'dead-free'], load_section: ['5010'], __all__: ['dead-standard', '5010'] }, platforms: { Instagram: { categories: ['قسم محذوف', 'قسم اختبار الحمل'], services: { deleted_meta: ['dead-standard'] } } } },
    adminFreeServicesInitializedAt: { initialized: true, initializedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), source: 'firebase-existing', count: 2 }
  }
};

const now = Date.now();
for (let u = 1; u <= USER_COUNT; u++) {
  const username = 'loaduser' + String(u).padStart(5, '0');
  users[username] = { username, displayName: 'مستخدم اختبار ' + u, role: 'user', status: 'active', balance: 1000, totalOrders: ORDERS_PER_USER };
  const userOrders = Object.create(null);
  for (let j = 1; j <= ORDERS_PER_USER; j++) {
    const serial = (u - 1) * ORDERS_PER_USER + j;
    const key = 'load_order_' + String(serial).padStart(7, '0');
    const row = { id: String(3000000 + serial), user: username, status: 'completed', createdAt: new Date(now - serial * 1000).toISOString(), serviceName: 'Synthetic Load Service', serviceId: '5010', quantity: 1, charge: 0.01, total: 0.01 };
    orders[key] = row;
    userOrders[key] = row;
  }
  ordersByUser.set(username, userOrders);
}

let dbReads = 0;
let dbWrites = 0;
const getAtPath = parts => {
  let value = root;
  for (const part of parts) {
    if (!value || typeof value !== 'object') return null;
    value = value[part];
  }
  return value === undefined ? null : value;
};
const setAtPath = (parts, value) => {
  if (!parts.length) return;
  let valueAt = root;
  for (const part of parts.slice(0, -1)) {
    if (!valueAt[part] || typeof valueAt[part] !== 'object') valueAt[part] = {};
    valueAt = valueAt[part];
  }
  const key = parts[parts.length - 1];
  if (value === null) delete valueAt[key]; else valueAt[key] = value;
};
const dbServer = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    let pathname = decodeURIComponent(url.pathname).replace(/\/+$/, '').replace(/\.json$/, '');
    const parts = pathname.split('/').filter(Boolean);
    if (req.method === 'GET') {
      dbReads++;
      if (parts[0] === 'orders' && parts.length === 1 && url.searchParams.has('equalTo')) {
        let owner = '';
        try { owner = JSON.parse(url.searchParams.get('equalTo')); } catch (_) { owner = ''; }
        const result = ordersByUser.get(String(owner || '')) || {};
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(result));
      }
      const value = getAtPath(parts);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(value));
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    const value = body ? JSON.parse(body) : null;
    dbWrites++;
    if (req.method === 'PUT') {
      setAtPath(parts, value);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(value));
    }
    if (req.method === 'PATCH') {
      for (const [key, row] of Object.entries(value || {})) setAtPath([...parts, ...String(key).split('/')], row);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(getAtPath(parts)));
    }
    if (req.method === 'DELETE') {
      setAtPath(parts, null);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end('null');
    }
    res.writeHead(405); res.end();
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: String(error.message || error) }));
  }
});

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve(server.address().port);
    });
  });
}
function sessionToken(username) {
  const payload = Buffer.from(JSON.stringify({ username, role: 'user', iat: Date.now(), sessionId: 'synthetic-load' })).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return payload + '.' + signature;
}
async function waitForApp(baseUrl, child) {
  const deadline = Date.now() + 30000;
  let lastError;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('server exited before health check: ' + child.exitCode);
    try {
      const response = await fetch(baseUrl + '/healthz', { signal: AbortSignal.timeout(1800) });
      if (response.ok) return;
      lastError = new Error('health HTTP ' + response.status);
    } catch (error) { lastError = error; }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error('server health timeout: ' + String(lastError?.message || lastError || 'unknown'));
}
async function mapLimit(items, limit, worker) {
  let next = 0;
  const results = new Array(items.length);
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}
function percentile(values, pct) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.min(sorted.length - 1, Math.ceil((pct / 100) * sorted.length) - 1)].toFixed(2));
}

(async () => {
  const tempData = fs.mkdtempSync(path.join(os.tmpdir(), 'sada-load-4k-'));
  fs.writeFileSync(path.join(tempData, 'services.json'), JSON.stringify({ 'stale-local-service': { id: 'stale-local-service', groups: ['قسم محذوف'] } }));
  fs.writeFileSync(path.join(tempData, 'category_meta.json'), JSON.stringify({ stale_local_meta: { name: 'قسم محذوف', serviceKeys: ['stale-local-service'] } }));
  fs.writeFileSync(path.join(tempData, 'free_services.json'), JSON.stringify({ 'dead-free': { id: 'dead-free', groups: ['قسم محذوف'] }, 'live-free': { id: 'live-free', groups: ['قسم اختبار الحمل'] } }));
  fs.writeFileSync(path.join(tempData, 'manual_services.json'), JSON.stringify({ 'dead-manual': { id: 'dead-manual', serviceKind: 'manual_support', groups: ['قسم محذوف'] }, 'live-manual': { id: 'live-manual', serviceKind: 'manual_support', groups: ['قسم اختبار الحمل'] } }));
  fs.writeFileSync(path.join(tempData, 'catalog_settings.json'), JSON.stringify({ catalogOrder: { categories: ['قسم محذوف', 'قسم_اختبار_الحمل_'], services: {} }, catalogDeletedSections: {} }));
  const dbPort = await listen(dbServer);
  const probeServer = http.createServer();
  const appPort = await listen(probeServer);
  await new Promise(resolve => probeServer.close(resolve));
  const baseUrl = 'http://127.0.0.1:' + appPort;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: PROJECT,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(appPort),
      FIREBASE_DATABASE_URL: 'http://127.0.0.1:' + dbPort,
      FIREBASE_ALLOW_UNAUTHENTICATED: 'true',
      SESSION_SECRET,
      SADA_DATA_DIR: tempData,
      SADA_APP_ROOT: PROJECT,
      SADA_CATALOG_EMPTY_RETRY_MS: '500'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk.toString(); if (logs.length > 12000) logs = logs.slice(-12000); });
  child.stderr.on('data', chunk => { logs += chunk.toString(); if (logs.length > 12000) logs = logs.slice(-12000); });
  const latencies = [];
  const failures = [];
  try {
    const bootStarted = performance.now();
    await waitForApp(baseUrl, child);
    const startupToHealthMs = Number((performance.now() - bootStarted).toFixed(2));
    // Exercise real startup hydration against a remote tombstone plus stale local cache.
    const catalogResponse = await fetch(baseUrl + '/api/catalog?path=services', { signal: AbortSignal.timeout(15000) });
    const catalogBody = await catalogResponse.json();
    if (!catalogResponse.ok || catalogBody.ok !== true || !catalogBody.value?.['5010'] || catalogBody.value['dead-standard'] || catalogBody.value['stale-local-service']) throw new Error('catalog tombstone hydration did not filter stale service rows');
    const metaResponse = await fetch(baseUrl + '/api/catalog?path=categoryMeta', { signal: AbortSignal.timeout(15000) });
    const metaBody = await metaResponse.json();
    if (!metaResponse.ok || metaBody.ok !== true || metaBody.value?.deleted_meta || metaBody.value?.load_section_duplicate || !metaBody.value?.load_section) throw new Error('catalog metadata deduplication/tombstone hydration failed');
    // Optional free-store reconciliation runs in the background after the fast standard
    // catalog response. Wait for the background read-back rather than racing its completion.
    const freeSyncDeadline=Date.now()+15000;
    while(root.adminFreeServices['dead-free']&&Date.now()<freeSyncDeadline)await new Promise(resolve=>setTimeout(resolve,100));
    const freeAfter = JSON.parse(fs.readFileSync(path.join(tempData, 'free_services.json'), 'utf8'));
    const manualAfter = JSON.parse(fs.readFileSync(path.join(tempData, 'manual_services.json'), 'utf8'));
    if (freeAfter['dead-free'] || !freeAfter['live-free'] || manualAfter['dead-manual'] || !manualAfter['live-manual']) throw new Error('free/manual local stores did not honor the permanent deletion ledger');
    if (root.services['dead-standard'] || root.categoryMeta.deleted_meta || root.categoryMeta.load_section_duplicate || root.adminFreeServices['dead-free'] || root.settings.catalogOrder.categories.some(name => String(name).includes('محذوف'))) throw new Error('Firebase fixture still contains tombstoned/duplicate catalog rows');
    const catalogHydrationVerified = true;
    // Measure a real first HTML response and 1,000 conditional revalidations.
    const htmlStarted = performance.now();
    const htmlFirst = await fetch(baseUrl + '/index.html', { signal: AbortSignal.timeout(15000) });
    const htmlBytes = (await htmlFirst.arrayBuffer()).byteLength;
    const htmlWireBytes = Number(htmlFirst.headers.get('content-length') || 0);
    const htmlLoadMs = Number((performance.now() - htmlStarted).toFixed(2));
    const htmlEtag = htmlFirst.headers.get('etag');
    const htmlCacheControl = String(htmlFirst.headers.get('cache-control') || '');
    if (!htmlFirst.ok || !htmlEtag || !/max-age=0/.test(htmlCacheControl) || !/must-revalidate/.test(htmlCacheControl)) throw new Error('HTML first load or revalidation headers are missing');
    const htmlRevalidateTimes = [], htmlRevalidateFailures = [];
    const htmlRevalidateStarted = performance.now();
    const revalidationResults = await mapLimit(Array.from({ length: 1000 }, (_, i) => i), 80, async i => {
      const t0 = performance.now();
      try {
        const response = await fetch(baseUrl + '/index.html', { headers: { 'If-None-Match': htmlEtag }, signal: AbortSignal.timeout(10000) });
        htmlRevalidateTimes.push(performance.now() - t0);
        if (response.status !== 304) { htmlRevalidateFailures.push({ index: i, status: response.status }); return false; }
        return true;
      } catch (error) { htmlRevalidateFailures.push({ index: i, error: String(error.message || error).slice(0, 100) }); return false; }
    });
    const htmlRevalidateElapsedMs = performance.now() - htmlRevalidateStarted;
    const html304Count = revalidationResults.filter(Boolean).length;
    if (html304Count !== 1000) throw new Error('HTML ETag load test failed: ' + html304Count + '/1000 conditional requests returned 304');
    const started = performance.now();
    const usersList = Array.from({ length: USER_COUNT }, (_, i) => 'loaduser' + String(i + 1).padStart(5, '0'));
    const results = await mapLimit(usersList, CONCURRENCY, async username => {
      const t0 = performance.now();
      try {
        const response = await fetch(baseUrl + '/api/user/orders', {
          headers: { Cookie: 'sadairaq_sid=' + sessionToken(username), Accept: 'application/json' },
          signal: AbortSignal.timeout(15000)
        });
        const body = await response.json();
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);
        if (!response.ok || body.ok !== true || !Array.isArray(body.orders) || body.orders.length !== ORDERS_PER_USER || body.orders.some(order => order.user !== username)) {
          failures.push({ username, status: response.status, returned: body.orders?.length, error: body.error || body.warning || 'response validation failed' });
          return false;
        }
        return true;
      } catch (error) {
        failures.push({ username, error: String(error.message || error).slice(0, 180) });
        return false;
      }
    });
    const elapsedMs = performance.now() - started;
    const successCount = results.filter(Boolean).length;
    const health = await fetch(baseUrl + '/healthz').then(response => response.json()).catch(() => null);
    const report = {
      mode: 'local synthetic read load; no production Firebase/Railway access',
      syntheticUsers: USER_COUNT,
      syntheticOrders: USER_COUNT * ORDERS_PER_USER,
      concurrentRequests: CONCURRENCY,
      startupToHealthMs,
      htmlFirstLoadMs: htmlLoadMs,
      htmlFirstLoadBytes: htmlBytes,
      htmlFirstLoadWireBytes: htmlWireBytes,
      htmlFirstLoadEncoding: htmlFirst.headers.get('content-encoding') || 'identity',
      html304Revalidation: { requests: 1000, successful304: html304Count, failed: htmlRevalidateFailures.length, elapsedSeconds: Number((htmlRevalidateElapsedMs / 1000).toFixed(2)), requestsPerSecond: Number((html304Count / (htmlRevalidateElapsedMs / 1000)).toFixed(2)), latencyMs: { p50: percentile(htmlRevalidateTimes, 50), p95: percentile(htmlRevalidateTimes, 95), p99: percentile(htmlRevalidateTimes, 99), max: Number(Math.max(0, ...htmlRevalidateTimes).toFixed(2)) }, failures: htmlRevalidateFailures.slice(0, 5) },
      apiPath: 'GET /api/user/orders',
      successfulRequests: successCount,
      failedRequests: failures.length,
      totalElapsedSeconds: Number((elapsedMs / 1000).toFixed(2)),
      requestsPerSecond: Number((successCount / (elapsedMs / 1000)).toFixed(2)),
      latencyMs: { p50: percentile(latencies, 50), p95: percentile(latencies, 95), p99: percentile(latencies, 99), max: Number(Math.max(0, ...latencies).toFixed(2)) },
      mockFirebaseReads: dbReads,
      mockFirebaseWrites: dbWrites,
      memoryMb: { rss: Number((process.memoryUsage().rss / 1048576).toFixed(1)), heapUsed: Number((process.memoryUsage().heapUsed / 1048576).toFixed(1)) },
      healthOk: !!health && health.status !== 'error',
      catalogTombstoneHydrationVerified: catalogHydrationVerified,
      failureSamples: failures.slice(0, 10)
    };
    console.log(JSON.stringify(report, null, 2));
    if (successCount !== USER_COUNT || failures.length) process.exitCode = 1;
  } finally {
    child.kill('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise(resolve => setTimeout(resolve, 15000))]).catch(() => {});
    dbServer.close();
    dbServer.closeAllConnections?.();
    try { fs.rmSync(tempData, { recursive: true, force: true }); } catch (_) {}
    if (process.exitCode && logs) console.error('LOCAL SERVER LOG TAIL:\n' + logs.slice(-5000));
  }
})().then(() => {
  process.exit(process.exitCode || 0);
}).catch(error => {
  console.error('LOAD_TEST_FAILED', String(error?.stack || error));
  process.exitCode = 1;
  try { dbServer.close(); dbServer.closeAllConnections?.(); } catch (_) {}
  process.exit(1);
});
