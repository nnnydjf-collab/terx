'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const start = html.indexOf('  function serviceCatalogIds55(s){');
const end = html.indexOf('  function presetImage55', start);
assert.ok(start >= 0 && end > start, 'service catalog membership helpers exist');
const source = html.slice(start, end).trim();

const instagramService = {
  fbKey: 'internal-4021', providerId: 'provider-a', providerServiceId: '8842',
  app: 'Instagram', platforms: ['Instagram'], platformsExplicit: true,
  groups: ['إنستغرام اللايكات 2026/11/21'], name: 'Instagram likes service'
};
const window = { SEL_PLAT: 'all', ALL_CATS: Object.create(null), ALL_SVCS_ARR: [instagramService], SECTION_META: Object.create(null) };
const context = {
  window,
  serviceGroupIndex55: new Map(),
  text(value) { return String(value ?? '').trim(); },
  normalizePlatform(value) {
    const v=String(value ?? '').trim().toLowerCase();
    if (!v || v === 'all' || v === '__all__' || v === 'الكل') return 'all';
    if (v === 'instagram' || v === 'انستغرام' || v === 'انستجرام') return 'Instagram';
    if (v === 'sadairaq' || v === 'عروض تيركس العراق') return 'SadaIraq';
    if (v === 'tiktok' || v === 'تيك توك') return 'TikTok';
    return v;
  },
  key(value) { return String(value ?? '').trim().toLowerCase().normalize('NFKC').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[ًٌٍَُِّْـ]/g,''); },
  resolveMeta(name) { return window.SECTION_META[String(name)] || {}; },
  supports(row, platform) {
    if (!platform || platform === 'all') return true;
    const explicit=Array.isArray(row?.platforms)?row.platforms:[];
    const values=[row?.app,row?.platform,...explicit].map(v=>String(v ?? '').toLowerCase());
    return values.includes(String(platform).toLowerCase());
  },
  categoryMembershipAllows55(group, row, platform) {
    const meta=window.SECTION_META[String(group)]||{};
    const memberships=(Array.isArray(meta.platforms)?meta.platforms:[meta.platform||meta.platformScope]).filter(Boolean).map(v=>String(v).toLowerCase());
    if (meta.platformsExplicit && memberships.includes(String(platform).toLowerCase())) return true;
    if (memberships.includes(String(platform).toLowerCase())) return true;
    return String(platform).toLowerCase() === 'instagram' && String(row?.app).toLowerCase() === 'instagram';
  }
};
vm.createContext(context);
vm.runInContext(source, context);
const servicesInCategory = vm.runInContext('servicesInCategory', context);

// Synthetic render buckets are prefiltered, but active platform isolation remains mandatory.
for (const synthetic of [
  '__sada54_scoped__instagram__انستغرام_اللايكات_2026_11_21',
  '__sada_r2012_full_category_render__'
]) {
  window.ALL_CATS = { [synthetic]: [instagramService] };
  window.SEL_PLAT = 'all';
  const result = servicesInCategory(synthetic);
  assert.equal(result.length, 1, `synthetic bucket ${synthetic} must display its prefiltered service rows`);
}
window.ALL_CATS = { '__sada_r2012_full_category_render__': [instagramService] };
window.SEL_PLAT = 'TikTok';
assert.equal(servicesInCategory('__sada_r2012_full_category_render__').length, 0,
  'synthetic rendering must not leak services from another provider platform');

// Normal category membership still stays strict.
window.ALL_CATS = { 'إنستغرام اللايكات 2026/11/21': [instagramService] };
window.SEL_PLAT = 'Instagram';
assert.equal(servicesInCategory('إنستغرام اللايكات 2026/11/21').length, 1);
assert.equal(servicesInCategory('not-the-service-category').length, 0);

// Regression for the screenshot: a category's serviceKeys can be the sole
// relationship. The provider service itself may identify Instagram while the
// admin explicitly assigns that row to a Sada Offers category.
const metaLinkedInstagram = {
  fbKey: 'meta-link-01', providerId: 'p1', providerServiceId: '1002',
  service_id: 'legacy-1002', internalServiceId: 'internal-1002',
  app: 'Instagram', platforms: ['Instagram'], platformsExplicit: true,
  groups: [], name: 'مشاهدات إنستغرام'
};
window.SEL_PLAT = 'SadaIraq';
window.SECTION_META = {
  '🎁 عروض رأس السنة 🎁': {
    name: '🎁 عروض رأس السنة 🎁', platforms: ['SadaIraq'],
    platformsExplicit: true, serviceKeys: ['legacy-1002']
  }
};
context.serviceGroupIndex55.set('legacy-1002', ['🎁 عروض رأس السنة 🎁']);
window.ALL_CATS = { '🎁 عروض رأس السنة 🎁': [metaLinkedInstagram] };
window.ALL_SVCS_ARR = [metaLinkedInstagram];
assert.equal(servicesInCategory('🎁 عروض رأس السنة 🎁').length, 1,
  'serviceKeys-only assignment must render in the selected Sada category despite the provider network being Instagram');

// Legacy fallback must also resolve category membership via all stable IDs, not only fbKey.
window.ALL_CATS = {};
window.SEL_PLAT = 'SadaIraq';
assert.equal(servicesInCategory('🎁 عروض رأس السنة 🎁').length, 1,
  'metadata-only category membership must work without an ALL_CATS snapshot');
assert.equal(servicesInCategory('مشاهدات إنستغرام').length, 0,
  'Sada-only metadata assignment must not leak into an unrelated category');

assert.ok(source.includes("selected.startsWith('__sada54_scoped__')"));
assert.ok(source.includes('serviceVisibleInPlatform55(service,p,cat)'));
assert.ok(source.includes('serviceCatalogIds55(s)'));
assert.ok(source.includes("'provider_service_id'") && source.includes("'service_id'"), 'all supported stable IDs must be eligible for section serviceKeys links');
const pickerStart=html.lastIndexOf('window.buildCatDD=function(){');
const pickerEnd=html.indexOf('window.buildSvcDD=function(cat)',pickerStart);
assert.ok(pickerStart>=0&&pickerEnd>pickerStart);
const picker=html.slice(pickerStart,pickerEnd);
assert.ok(picker.includes("allRows.filter(s=>serviceVisibleInPlatform55(s,active))"));
assert.ok(picker.includes('serviceVisibleInPlatform55(s,active,name)'));

const linkIndexStart = html.indexOf('  const linkIdsForIndex=row=>');
const linkIdsEnd = html.indexOf('\n', linkIndexStart);
const rowsIndexStart = html.indexOf('  const rowsByKey=new Map();', linkIdsEnd);
const rowsIndexEnd = html.indexOf('  try{for(const [name,meta]', rowsIndexStart);
assert.ok(linkIndexStart >= 0 && linkIdsEnd > linkIndexStart && rowsIndexStart > linkIdsEnd && rowsIndexEnd > rowsIndexStart, 'final customer catalog metadata ID index exists');
const linkIndexSource = html.slice(linkIndexStart, linkIdsEnd) + '\n' + html.slice(rowsIndexStart, rowsIndexEnd);
const indexedRow = { providerServiceId: 'provider-only-77', service_id: 'legacy-only-77', internalId: 'internal-only-77' };
const linkContext = {
  source: [], sourceVersion: '', metaSignature: '',
  categoryIndexSource: null, categoryIndexRows: null, categoryIndexSignature: '',
  window: { SECTION_META: {} },
  catsMap: () => ({ '🎁 عروض رأس السنة 🎁': [indexedRow] }),
  serviceGroups: () => [],
  norm: value => String(value ?? '').trim().toLowerCase()
};
vm.createContext(linkContext);
const linkedRowsByKey = vm.runInContext(`(()=>{${linkIndexSource};return rowsByKey})()`, linkContext);
for (const id of ['provider-only-77', 'legacy-only-77', 'internal-only-77']) {
  assert.equal(linkedRowsByKey.get(id)?.[0], indexedRow, `serviceKeys lookup must resolve ${id} from the customer catalog snapshot`);
}
assert.ok(linkIndexSource.includes('Object.values(catsMap()||{}).flatMap'), 'serviceKeys links must also resolve rows present in ALL_CATS');
assert.ok(html.slice(rowsIndexEnd).includes('rowsByKey.get(String(serviceKey))||[]'), 'metadata link resolver must iterate all matched rows safely');
console.log('PASS: final serviceKeys resolver indexes providerServiceId, service_id, internalId and ALL_CATS snapshot rows.');

console.log('R21.55_SERVICE_CATEGORY_MEMBERSHIP_PASS: synthetic buckets, serviceKeys-only metadata assignments, provider/platform scope and legacy fallback verified.');


// R21.56 server-side regression: all legacy and provider ID aliases share one index.
const serverSourceR2156 = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

const aliasStart = serverSourceR2156.indexOf('const CATALOG_SERVICE_ID_FIELDS = Object.freeze([');
const aliasEnd = serverSourceR2156.indexOf('\nfunction catalogFrontendPlatformId', aliasStart);
assert.ok(aliasStart >= 0 && aliasEnd > aliasStart, 'shared service identity helper exists');
const aliasSource = serverSourceR2156.slice(aliasStart, aliasEnd);

const projectStart = serverSourceR2156.indexOf('function catalogProjectServiceMemberships(');
const projectEnd = serverSourceR2156.indexOf('\nconst CATALOG_GLOBAL_SECTION_NAME', projectStart);
assert.ok(projectStart >= 0 && projectEnd > projectStart, 'server catalog projection exists');
const projectSource = serverSourceR2156.slice(projectStart, projectEnd);

const serverAliasContextR2156 = {
  catalogObject(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  },
  decodeCatalogDisplayLabel(value) { return String(value ?? '').trim(); },
  normalizeCatalogLabel(value) {
    return String(value ?? '').trim().toLowerCase().normalize('NFKC')
      .replace(/[\uFE0E\uFE0F\u200D]/g, '')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[^\p{L}\p{N}]+/gu, '');
  },
  catalogPlatformScope(value) {
    const text = String(value ?? '').trim().toLowerCase();
    if (['sadairaq', 'عروض تيركس العراق'].includes(text)) return 'sadairaq';
    if (text === 'instagram' || text === 'انستغرام') return 'instagram';
    if (text === 'all' || text === 'الكل') return 'all';
    return '';
  },
  catalogRowGroups(row) {
    const result = [];
    for (const value of [...(Array.isArray(row?.groups) ? row.groups : []), ...(Array.isArray(row?.categories) ? row.categories : []), row?.category, row?.section, row?.sectionName]) {
      const label = String(value ?? '').trim();
      if (label && !result.some(item => item.toLowerCase() === label.toLowerCase())) result.push(label);
    }
    return result;
  },
  Map, Set, Object, String, Array
};
vm.createContext(serverAliasContextR2156);
vm.runInContext(aliasSource + "\nfunction catalogFrontendPlatformId(value){const scope=catalogPlatformScope(value);return ({sadairaq:'SadaIraq',instagram:'Instagram',all:'all'})[scope]||'';}\n" + projectSource, serverAliasContextR2156, { timeout: 1000 });

const serverAliasFieldsR2156 = [
  'firebaseKey', '_key', 'key', 'serviceKey', 'siteServiceId', 'internalServiceId',
  'internalId', 'sadaServiceId', 'serviceCode', 'id', 'serviceId', 'serviceID',
  'catalogId', 'providerServiceId', 'providerServiceID', 'provider_service_id',
  'smmpartyId', 'smmparty_id', 'sourceServiceId', 'sourceId', 'externalId', 'service_id'
];
const serverAliasRowR2156 = {
  fbKey: 'fb-primary-1',
  app: 'Instagram', platforms: ['Instagram'], platformsExplicit: true,
  groups: [], categories: [], name: 'Instagram likes',
  providerId: 'provider-x'
};
serverAliasFieldsR2156.forEach((field, index) => { serverAliasRowR2156[field] = 'legacy-id-' + index; });

const serverAliasIdentitySetR2156 = vm.runInContext('catalogServiceIdentitySet', serverAliasContextR2156)({ 'fb-primary-1': serverAliasRowR2156 });
for (const alias of ['fb-primary-1', ...serverAliasFieldsR2156.map((_, i) => 'legacy-id-' + i)]) {
  assert.ok(serverAliasIdentitySetR2156.has(alias), `catalog identity set recognizes ${alias}`);
}

const serverAliasSectionNameR2156 = '🎁 عروض رأس السنة 🎁';
const serverAliasServiceKeysR2156 = ['legacy-id-0', 'legacy-id-4', 'legacy-id-12', 'legacy-id-21'];
const serverAliasProjectedR2156 = vm.runInContext('catalogProjectServiceMemberships', serverAliasContextR2156)(
  { 'fb-primary-1': serverAliasRowR2156 },
  { sectionA: { name: serverAliasSectionNameR2156, platforms: ['SadaIraq'], platformsExplicit: true, serviceKeys: serverAliasServiceKeysR2156 } }
);
assert.ok(serverAliasProjectedR2156['fb-primary-1'].groups.includes(serverAliasSectionNameR2156),
  'server projects a serviceKeys-only membership into the public/customer catalog');
assert.ok(serverAliasProjectedR2156['fb-primary-1'].categories.includes(serverAliasSectionNameR2156),
  'the categories alias remains in sync with groups');
assert.deepEqual(Array.from(serverAliasProjectedR2156['fb-primary-1'].apps), ['Instagram'],
  'an explicit Sada Offers membership does not rewrite the provider execution platform');

console.log('R21.56_SERVER_SERVICE_ALIAS_REGRESSION_PASS: all legacy/provider ID aliases are indexed and serviceKeys-only membership reaches the customer catalog.');
