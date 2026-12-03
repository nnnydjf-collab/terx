'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { buildCatalogSnapshotRestoreState, labelKey, mergeDeletionLedgers } = require('../catalog-backup');

let passed = 0;
function check(name, fn) { fn(); passed++; console.log(`PASS ${passed}: ${name}`); }

check('Arabic category labels normalize spaces, underscores, emoji and punctuation to one identity', () => {
  assert.equal(labelKey('🎁 عروض رأس السنة 🎁'), labelKey('عروض_رأس_السنة_'));
  assert.equal(labelKey('الأرخص مبيعاً اليوم'), labelKey('الأرخص_مبيعاً_اليوم'));
  assert.equal(labelKey('قسم نشط'), labelKey('قسم-نشط'));
});

check('deletion ledger merges current, backup and local tombstones without losing deleted service/meta keys', () => {
  const ledger = mergeDeletionLedgers(
    { old: { name: 'عروض رأس السنة', metaKeys: ['meta-a'], deletedServiceKeys: ['svc-a'] } },
    { old: { name: 'عروض_رأس_السنة_', metaKeys: ['meta-b'], deletedServiceKeys: ['svc-b'] }, another: { name: 'قسم قديم' } }
  );
  assert.deepEqual(ledger.old.metaKeys.sort(), ['meta-a', 'meta-b']);
  assert.deepEqual(ledger.old.deletedServiceKeys.sort(), ['svc-a', 'svc-b']);
  assert.ok(ledger.another);
});

const deletedLedger = {
  oldOffers: {
    name: '🎁 عروض رأس السنة 🎁',
    normalizedName: labelKey('عروض رأس السنة'),
    metaKeys: ['meta-old', 'meta-old-duplicate'],
    deletedServiceKeys: ['dead-standard', 'dead-free', 'dead-manual'],
    platforms: ['Instagram', 'SadaIraq']
  }
};
const backup = {
  firebaseData: {
    services: {
      'dead-standard': { id: 'dead-standard', name: 'خدمة قديمة', groups: ['عروض رأس السنة'] },
      'live-shared': { id: 'live-shared', name: 'خدمة مشتركة', groups: ['عروض_رأس_السنة_', 'قسم نشط'] },
      'live-active': { id: 'live-active', name: 'خدمة نشطة', groups: ['قسم نشط'] }
    },
    adminFreeServices: {
      'dead-free': { id: 'dead-free', name: 'مجاني قديم', groups: ['عروض رأس السنة'] },
      'live-free': { id: 'live-free', name: 'مجاني نشط', groups: ['قسم نشط'] }
    },
    categoryMeta: {
      'meta-old': { name: 'عروض رأس السنة', serviceKeys: ['dead-standard', 'live-shared'] },
      'meta-old-duplicate': { name: 'عروض_رأس_السنة_', serviceKeys: ['dead-standard'] },
      'meta-active': { name: 'قسم نشط', serviceKeys: ['live-active', 'live-shared', 'live-free'] }
    },
    providerServices: { 'provider-1': { id: 'provider-1', name: 'مزود اختبار' } },
    settings: {
      catalogOrder: {
        categories: ['عروض رأس السنة', 'قسم نشط'],
        services: { 'meta-old': ['dead-standard', 'live-shared'], 'عروض رأس السنة': ['dead-free'], 'meta-active': ['live-active', 'live-shared'], __all__: ['dead-standard', 'live-active'] },
        platforms: {
          Instagram: { categories: ['عروض_رأس_السنة_', 'قسم نشط'], services: { 'meta-old': ['dead-standard'], 'meta-active': ['live-active'] } },
          SadaIraq: { categories: ['عروض رأس السنة'], services: { 'عروض رأس السنة': ['dead-free'] } }
        }
      },
      catalogDeletedSections: {}
    },
    users: { keepUser: { username: 'keepUser', balance: 9 } },
    orders: { keepOrder: { id: '3001', user: 'keepUser', status: 'completed' } }
  },
  serverData: {
    'services.json': {},
    'free_services.json': { 'dead-free': { id: 'dead-free', groups: ['عروض رأس السنة'] }, 'live-free': { id: 'live-free', groups: ['قسم نشط'] } },
    'manual_services.json': { 'dead-manual': { id: 'dead-manual', groups: ['عروض رأس السنة'] }, 'live-manual': { id: 'live-manual', groups: ['قسم نشط'] } },
    'catalog_settings.json': { catalogOrder: { categories: ['🎁 عروض رأس السنة 🎁', 'قسم نشط'], services: { 'old-order': ['dead-standard'] } } }
  }
};

const state = buildCatalogSnapshotRestoreState(backup, Date.now(), deletedLedger);

check('restoring an older backup keeps deleted categories out after category/order reconstruction', () => {
  const root = state.rootPatch;
  assert.ok(root);
  assert.ok(!root.categoryMeta['meta-old']);
  assert.ok(!root.categoryMeta['meta-old-duplicate']);
  assert.ok(root.categoryMeta['meta-active']);
  const categories = root.settings.catalogOrder.categories.map(labelKey);
  assert.ok(!categories.includes(labelKey('عروض رأس السنة')));
  assert.ok(categories.includes(labelKey('قسم نشط')));
  const allOrder = root.settings.catalogOrder.services.__all__ || [];
  assert.ok(!allOrder.includes('dead-standard'));
  for (const scope of Object.values(root.settings.catalogOrder.platforms)) {
    assert.ok(!(scope.categories || []).some(name => labelKey(name) === labelKey('عروض رأس السنة')));
    for (const ids of Object.values(scope.services || {})) assert.ok(!ids.includes('dead-standard') && !ids.includes('dead-free'));
  }
});

check('restored ordinary, free and manual service stores respect the same permanent deletion ledger', () => {
  const root = state.rootPatch;
  assert.ok(!root.services['dead-standard']);
  assert.ok(root.services['live-active']);
  assert.ok(root.services['live-shared']);
  assert.ok(!root.adminFreeServices['dead-free']);
  assert.ok(root.adminFreeServices['live-free']);
  assert.ok(!state.localFilePatch['manual_services.json']['dead-manual']);
  assert.ok(state.localFilePatch['manual_services.json']['live-manual']);
  assert.ok(state.localFilePatch['free_services.json']['live-free']);
});

check('shared service remains active in its other category when its deleted category is restored from backup', () => {
  const row = state.rootPatch.services['live-shared'];
  assert.deepEqual(row.groups, ['قسم نشط']);
  assert.deepEqual(row.categories, ['قسم نشط']);
  assert.ok(state.rootPatch.categoryMeta['meta-active'].serviceKeys.includes('live-shared'));
});

check('tombstone remains part of the resulting Firebase settings and customer records remain untouched', () => {
  assert.ok(state.rootPatch.settings.catalogDeletedSections.oldOffers);
  assert.deepEqual(state.rootPatch.users, undefined);
  assert.deepEqual(state.rootPatch.orders, undefined);
  assert.equal(backup.firebaseData.users.keepUser.balance, 9);
  assert.equal(backup.firebaseData.orders.keepOrder.status, 'completed');
});

check('server deduplicates equivalent category metadata while merging platform scopes and service memberships', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = server.indexOf('function decodeCatalogDisplayLabel(');
  const end = server.indexOf('\nfunction normalizeCatalogKey(', start);
  assert.ok(start >= 0 && end > start);
  const helpers = server.slice(start, end);
  const output = vm.runInNewContext(`(()=>{const catalogObject=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};${helpers};return dedupeCatalogCategoryMeta({
    a:{name:'🎁 عروض رأس السنة 🎁',platforms:['SadaIraq'],serviceKeys:['11']},
    b:{name:'عروض_رأس_السنة_',platforms:['Instagram'],serviceKeys:['12']}
  })})()`);
  assert.equal(Object.keys(output).length, 1);
  const row = Object.values(output)[0];
  assert.deepEqual(Array.from(row.serviceKeys).sort(), ['11', '12']);
  assert.deepEqual(Array.from(row.platforms).sort(), ['Instagram', 'SadaIraq']);
});

check('provider catalogue deletion requires two complete observations four minutes apart', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = server.indexOf('function providerCatalogLooksComplete(');
  const end = server.indexOf('\nfunction clearProviderMissingChecks(', start);
  assert.ok(start >= 0 && end > start);
  const helpers = server.slice(start, end);
  const result = vm.runInNewContext(`(()=>{
    const hasExplicitSiteServiceDisable=row=>row?.enabled===false||row?.active===false;
    const nowISO=()=>new Date().toISOString();
    ${helpers};
    const svc={providerMissingChecks:0};
    const t0='2026-11-22T00:00:00.000Z';
    const t1='2026-11-22T00:05:00.000Z';
    const partial=providerCatalogLooksComplete([{service:'1'},{bad:true}],new Map([['1',{}]]));
    const first=recordProviderMissingCheck(svc,true,t0);
    const tooSoon=recordProviderMissingCheck(svc,true,'2026-11-22T00:02:00.000Z');
    const second=recordProviderMissingCheck(svc,true,t1);
    return {partial,first,tooSoon,second,svc};
  })()`);
  assert.equal(result.partial, false);
  assert.equal(result.first.removed, false);
  assert.equal(result.tooSoon.changed, false);
  assert.equal(result.second.removed, true);
  assert.equal(result.svc.providerAvailabilityReason, 'provider_confirmed_removed');
});

check('provider price sync is scheduled with a bounded minimum interval and a live price guard before order creation', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(server.includes('async function runProviderPriceSync(options={})'));
  assert.ok(server.includes('const gap=Math.max(5,Number(p.intervalMinutes)||10)*60*1000'));
  assert.ok(server.includes('await guardServicePrice('));
  assert.ok(server.includes('PRICE_WATCH_MINUTES)||5')); // bounded automatic supplier price refresh every five minutes by default.
  assert.ok(server.includes('priceGuardPersist('));
  assert.ok(server.includes('provider_catalog_unverified'));
});


check('provider price change recalculates the customer selling price from the configured profit percentage', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const start = server.indexOf('function pricedPatch(s,base,pct){');
  const end = server.indexOf('\n// Firebase REST multi-path PATCH', start);
  assert.ok(start >= 0 && end > start);
  const fn = server.slice(start, end);
  const result = vm.runInNewContext(`(()=>{const FIXED_RATE=1250;const nowISO=()=>'2026-11-22T00:00:00.000Z';${fn};return pricedPatch({},0.20,50)})()`);
  assert.equal(result.providerRateUsd, 0.2);
  assert.equal(result.markupPct, 50);
  assert.equal(result.sellingUsd, 0.3);
  assert.equal(result.price, 375);
  assert.equal(result.basePrice, 250);
});

console.log(`CATALOG_RESTORE_PASS ${passed} checks`);
