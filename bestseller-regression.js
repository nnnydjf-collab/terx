'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const buildId = fs.readFileSync(path.join(root, 'BUILD_ID.txt'), 'utf8').trim();

function normalizeCatalogLabel(value) {
  return String(value ?? '').toLocaleLowerCase('ar').normalize('NFKC')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[\s._\-–—]+/gu, '').replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '').replace(/[^\p{L}\p{N}]/gu, '');
}
const context = {
  normalizeCatalogLabel,
  canonicalServicePlatform: row => ({ serviceApp: row?.serviceApp || row?.app || row?.platform || '' }),
  // Match the production public projection boundary: supplier IDs/rates never leave the server.
  publicCatalogServiceRow: (row, key) => {
    const allowed = ['name','description','groups','categories','category','app','apps','platform','platforms',
      'serviceApp','servicePlatform','platformScope','platformsExplicit','explicitPlatformMembership',
      'globalCatalogSection','isGlobalCatalogSection','isSadaOffers','min','max','image'];
    const out = {};
    for (const field of allowed) if (Object.prototype.hasOwnProperty.call(row, field)) out[field] = row[field];
    const id = String(row.siteServiceId || row.internalServiceId || row.sadaServiceId || row.catalogId || row.id || key || '');
    out.siteServiceId = id; out.internalServiceId = id; out.id = id; out.serviceId = id; out.fbKey = String(row.fbKey || key || '');
    return out;
  }
};
vm.createContext(context);
const start = server.indexOf('function normalizeBestSellerPlatform(value){');
const end = server.indexOf('\nfunction invalidateBestSellerCache()', start);
assert.ok(start >= 0 && end > start, 'server bestseller helper block exists');
vm.runInContext(server.slice(start, end) + '\nthis.__bestseller = { normalizeBestSellerPlatform, normalizeBestSellerSettings, bestSellerServicePlatforms, bestSellerEligibleOrder, bestSellerOrderServiceId, buildBestSellerIndex };', context);

const explicit = Array.from(context.__bestseller.bestSellerServicePlatforms({
  platformsExplicit: true,
  explicitPlatformMembership: true,
  platforms: ['tiktok'],
  apps: ['instagram'],
  app: 'Instagram',
  platform: 'Instagram',
  platformScope: 'sadairaq',
  globalCatalogSection: true,
  isGlobalCatalogSection: true,
  isSadaOffers: true
}));
assert.deepEqual(explicit, ['tiktok'], 'explicit chosen platform overrides stale scalar/global platform metadata');
const explicitEmpty = Array.from(context.__bestseller.bestSellerServicePlatforms({ platformsExplicit: true, platforms: [], app: 'Instagram', globalCatalogSection: true }));
assert.deepEqual(explicitEmpty, [], 'explicit empty platform membership must not be repopulated by stale legacy flags');

const services = [
  { key: 'svc-instagram-1', row: { siteServiceId: '1001', internalServiceId: '1001', id: '1001', serviceId: '77', providerId: 'provider-a', providerServiceId: '77', name: 'Instagram Followers', app: 'instagram', platforms: ['instagram'], platformsExplicit: true, enabled: true } },
  { key: 'svc-tiktok-1', row: { siteServiceId: '1002', internalServiceId: '1002', id: '1002', serviceId: '77', providerId: 'provider-b', providerServiceId: '77', name: 'TikTok Views', app: 'Instagram', platforms: ['tiktok'], platformsExplicit: true, platformScope: 'sadairaq', globalCatalogSection: true, enabled: true } },
  { key: 'svc-hidden', row: { siteServiceId: '1003', name: 'Hidden service', app: 'instagram', platforms: ['instagram'], platformsExplicit: true, providerAvailable: false, enabled: true } },
  { key: 'svc-instagram-2', row: { siteServiceId: '1004', internalServiceId: '1004', id: '1004', providerId: 'provider-a', providerServiceId: '78', name: 'Instagram Likes', app: 'instagram', platforms: ['instagram'], platformsExplicit: true, enabled: true } }
];
const orders = [
  { id: 'order-1', user: 'u1', siteServiceId: '1001', status: 'pending', createdAt: '2026-11-23T08:00:00Z' },
  { id: 'order-2', user: 'u2', siteServiceId: '1001', status: 'completed', createdAt: '2026-11-23T08:01:00Z' },
  { id: 'order-3', user: 'u4', siteServiceId: '1004', status: 'processing', createdAt: '2026-11-23T08:02:00Z' },
  { id: 'order-admin-test', user: 'admin', siteServiceId: '1001', status: 'completed', billingMode: 'admin-test' },
  { id: 'order-provider-pair', user: 'u3', siteServiceId: 'missing-legacy-alias', serviceId: 'provider-id-unknown', providerId: 'provider-b', providerServiceId: '77', status: 'processing' },
  { id: 'order-draft', user: 'u4', siteServiceId: '1001', status: 'draft' },
  { id: 'order-awaiting-without-provider', user: 'u5', siteServiceId: '1001', status: 'awaiting_provider' },
  { id: 'legacy-readonly', user: 'u6', siteServiceId: '1001', status: 'completed', legacyHistory: true, readOnly: true }
];
const settings = { enabled: true, platforms: ['instagram', 'tiktok', 'sadairaq'] };
const result = JSON.parse(JSON.stringify(context.__bestseller.buildBestSellerIndex(services, orders, settings)));
assert.equal(result.instagram.length, 2, 'two Instagram services with real orders are ranked in the section');
assert.equal(result.instagram[0].siteServiceId, '1001');
assert.equal(result.instagram[0].bestSellerOrderCount, 2, 'two real eligible order records count; test/draft/legacy records do not');
assert.equal(result.instagram[1].siteServiceId, '1004', 'the next service appears after the higher-order-count service');
assert.equal(result.instagram[1].bestSellerOrderCount, 1, 'one real order is counted for the second service');
assert.equal(result.tiktok.length, 1);
assert.equal(result.tiktok[0].siteServiceId, '1002');
assert.equal(result.tiktok[0].bestSellerOrderCount, 1, 'provider pair resolves collisions where provider service IDs repeat');
assert.ok(!server.slice(server.indexOf('function buildBestSellerIndex'), server.indexOf('function invalidateBestSellerCache')).includes('row.serviceId,...'), 'provider service IDs are not inserted into the site-ID alias map');
assert.equal(result.sadairaq, undefined, 'stale global metadata cannot leak the moved service to Sada Iraq');
assert.ok(!JSON.stringify(result).includes('provider-a') && !JSON.stringify(result).includes('provider-b'), 'provider identities are not returned to public clients');

const eligible = context.__bestseller.bestSellerEligibleOrder;
assert.equal(eligible({ id: '1', status: 'completed' }), true);
assert.equal(eligible({ id: '2', status: 'awaiting_provider', providerOrderId: '9001' }), true);
assert.equal(eligible({ id: '3', status: 'awaiting_provider' }), false);
assert.equal(eligible({ id: '4', status: 'rejected_before_save' }), false);
assert.equal(eligible({ id: '5', status: 'completed', testOrder: true }), false);
assert.equal(eligible({ id: '6', status: 'completed', legacyHistory: true, readOnly: true }), false);
assert.equal(context.__bestseller.normalizeBestSellerPlatform('إنستغرام'), 'instagram');
assert.equal(context.__bestseller.normalizeBestSellerPlatform('عروض تيركس العراق'), 'sadairaq');

// End-to-end wiring checks: admin settings are Firebase-backed; public counts are server-built;
// the customer picker injects a platform-scoped virtual category and sorts by the real count.
assert.ok(server.includes("if(p==='/api/admin/catalog/best-sellers'&&req.method==='GET')"));
assert.ok(server.includes("if(p==='/api/admin/catalog/best-sellers'&&req.method==='POST')"));
assert.ok(server.includes("if(p==='/api/public/best-sellers'&&req.method==='GET')"));
assert.ok(server.includes("firebaseWriteJson('settings/bestSellerSection',next,12000)"));
assert.ok(server.includes("firebaseGetJson('orders',20000)"));
assert.ok(server.includes('invalidateBestSellerCache();'));
assert.ok(html.includes("['bestsellers','الأكثر مبيعاً','fa-fire']"));
assert.ok(html.includes('id="sada-bestseller-enabled"'));
assert.ok(html.includes("confirmation:'SAVE_BEST_SELLER_SETTINGS'"));
assert.ok(html.includes("fetch('/api/public/best-sellers'"));
assert.ok(html.includes('bestSellerVirtual:true'));
assert.ok(html.includes('bestSellerPlatformId:platform'));
assert.match(html, /sort\(\(a,b\)=>b\.count-a\.count/);
assert.ok(html.includes("+' طلب'"), 'actual order count badge is rendered beside services');
assert.ok(server.includes('if(!explicit&&(row?.globalCatalogSection===true'));
assert.equal(pkg.buildId, buildId);
assert.equal(cfg.buildId, buildId);
assert.equal(fs.readFileSync(path.join(root, 'BUILD_ID.txt'), 'utf8').trim(), buildId);
assert.ok(html.includes(`name="sada-build-id" content="${buildId}"`));
assert.ok(!server.includes('SADA-4.0-R21.23-'));

console.log('R21.28_BESTSELLER_REGRESSION_PASS: real order counts, duplicate provider IDs, test/draft filtering, explicit platform scope, Firebase admin settings, and customer category wiring.');
