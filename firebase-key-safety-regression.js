'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function normalizeCatalogLabel(value) {
  return String(value ?? '').trim().toLocaleLowerCase('ar').normalize('NFKC')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[\s._\-–—]+/gu, '').replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}
const context = {
  normalizeCatalogLabel,
  decodeCatalogDisplayLabel: value => String(value ?? '').trim(),
  catalogObject: value => value && typeof value === 'object' && !Array.isArray(value) ? value : {}
};
vm.createContext(context);
const helperStart = server.indexOf('function normalizeCatalogKey(value){');
const helperEnd = server.indexOf('\nfunction catalogRowGroups(row){', helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, 'Firebase-safe key helpers exist');
vm.runInContext(server.slice(helperStart, helperEnd) + '\nthis.__helpers={normalizeCatalogKey,firebaseSafeCatalogMapKey,normalizeCatalogPinnedPositions,firstInvalidFirebaseObjectKey};', context);
const orderStart = server.indexOf('function canonicalCatalogOrder(orderValue,');
const orderEnd = server.indexOf('\nfunction syncCatalogServiceOrderChanges', orderStart);
assert.ok(orderStart >= 0 && orderEnd > orderStart, 'canonical catalog-order helper exists');
vm.runInContext(server.slice(orderStart, orderEnd) + '\nthis.__canonicalCatalogOrder=canonicalCatalogOrder;', context);

const names = [
  'انستقرام / تعليقات 📣',
  'انستقرام / المشاهدات / ريلز',
  'Instagram / Reels / Views',
  'TikTok #VIP [50] $1',
  'YouTube / إعجابات / سريع',
  'سناب شات / متابعين / ضمان'
];
const invalid = /[.#$/\[\]\u0000-\u001f\u007f]/;
for (const name of names) {
  const safe = context.__helpers.firebaseSafeCatalogMapKey(name);
  assert.ok(safe && !invalid.test(safe), `category map key must be Firebase-safe: ${name}`);
  assert.equal(normalizeCatalogLabel(safe), normalizeCatalogLabel(name), `safe slug must resolve to the original category label: ${name}`);
}

const rawPins = Object.fromEntries(names.map((name, i) => [name, i + 1]));
const safePins = JSON.parse(JSON.stringify(context.__helpers.normalizeCatalogPinnedPositions(rawPins)));
assert.equal(Object.keys(safePins).length, names.length);
assert.ok(Object.keys(safePins).every(key => !invalid.test(key)), 'all normalized pinned-position keys are Firebase-safe');
for (const name of names) {
  const target = normalizeCatalogLabel(name);
  assert.ok(Object.keys(safePins).some(key => normalizeCatalogLabel(key) === target), `pin lookup still resolves ${name}`);
}

// Legacy display-name keys are caught before write; canonical order transforms them safely.
const legacyOrder = {
  categories: names,
  services: Object.fromEntries(names.map(name => [context.__helpers.firebaseSafeCatalogMapKey(name), ['svc_1', 'svc_2']])),
  platforms: {
    all: { categories: names, pinnedPositions: rawPins, services: Object.fromEntries(names.map(name => [name, ['svc_1']])) },
    sadairaq: { categories: names, pinnedPositions: rawPins }
  }
};
assert.match(context.__helpers.firstInvalidFirebaseObjectKey(legacyOrder, 'settings/catalogOrder'), /pinnedPositions/);
const canonical = JSON.parse(JSON.stringify(context.__canonicalCatalogOrder(legacyOrder, {})));
assert.equal(context.__helpers.firstInvalidFirebaseObjectKey(canonical, 'settings/catalogOrder'), '', 'canonical catalog order has no Firebase-invalid JSON keys');
assert.ok(Object.keys(canonical.platforms.all.pinnedPositions).every(key => !invalid.test(key)));
assert.equal(canonical.platforms.all.pinnedPositions[context.__helpers.firebaseSafeCatalogMapKey(names[0])], 1);

// Regression for the reported batch size: 1,208 selected provider services are valid and split 750 + 458.
const providerServices = Array.from({ length: 1208 }, (_, i) => ({
  providerId: 'provider-main', providerServiceId: String(10000 + i),
  key: 'svc_' + String(i).padStart(8, '0'), category: names[i % names.length]
}));
const chunks = [providerServices.slice(0, 750), providerServices.slice(750)];
assert.deepEqual(chunks.map(chunk => chunk.length), [750, 458]);
let saved = 0;
for (const chunk of chunks) {
  const patch = {
    services: Object.fromEntries(chunk.map(row => [row.key, { providerId: row.providerId, providerServiceId: row.providerServiceId, category: row.category }])),
    categoryMeta: Object.fromEntries(names.map(name => [context.__helpers.firebaseSafeCatalogMapKey(name), { name }])),
    settings: { catalogOrder: canonical }
  };
  assert.equal(context.__helpers.firstInvalidFirebaseObjectKey(patch, 'patch'), '', 'a >1,208-service batch chunk must not contain invalid Firebase keys');
  saved += chunk.length;
}
assert.equal(saved, 1208);

// Both bulk-import pin writers and the pin-management endpoint must use safe keys.
assert.match(server, /nextPins\[categoryPinKey\]=1/);
assert.match(server, /nextSadaPins\[sadaCategoryPinKey\]=1/);
assert.match(server, /const pinKey=firebaseSafeCatalogMapKey\(known\.get\(key\)\)/);
assert.doesNotMatch(server, /nextPins\[categoryName\]/);
assert.doesNotMatch(server, /nextSadaPins\[categoryName\]/);
assert.match(server, /firstInvalidFirebaseObjectKey\(patchValue,patchPath\)/);
assert.match(server, /const categoryKey=dest==='__all__'\?'':firebaseSafeCatalogMapKey\(b\.categoryKey\|\|dest\)/);
assert.match(html, /const pinLabel=value=>[\s\S]*?const pinFor=name=>\{const label=pinLabel\(name\)/);
assert.match(html, /const batchSize=750,totalBatches=Math\.ceil\(records\.length\/batchSize\)/);

console.log('FIREBASE_KEY_SAFETY_PASS: slash/emoji category labels, legacy pin migration, guarded writes, and 1,208 selected services in 750+458 batches.');
