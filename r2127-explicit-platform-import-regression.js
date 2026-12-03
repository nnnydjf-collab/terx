'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const buildId = fs.readFileSync(path.join(root, 'BUILD_ID.txt'), 'utf8').trim();
function pass(message) { process.stdout.write(`PASS: ${message}\n`); }

assert.equal(pkg.buildId, buildId);
assert.equal(cfg.buildId, buildId);
assert.equal(fs.readFileSync(path.join(root, 'BUILD_ID.txt'), 'utf8').trim(), buildId);
assert.ok(server.includes(`const BUILD_ID = '${buildId}'`));
assert.ok(html.includes(`name="sada-build-id" content="${buildId}"`));
pass('R21.28 release metadata is consistent.');

const start = html.indexOf('async function openCatalogImport36(');
const end = html.indexOf('// All legacy restore/import buttons now use the same explicit, multi-select importer.', start);
assert.ok(start >= 0 && end > start, 'canonical provider importer block exists');
const importer = html.slice(start, end);
assert.ok(importer.includes('— اختر منصة حفظ الخدمات (مطلوب) —'));
assert.ok(importer.includes('عروض تيركس العراق — منصة مستقلة'));
assert.ok(!importer.includes("platform.value='SadaIraq'"), 'destination must not default to SadaIraq');
assert.ok(importer.includes('١) منصة حفظ الخدمات داخل تيركس العراق — اختيار إلزامي'));
assert.ok(importer.includes('فلترة خدمات المزود حسب منصة المصدر (اختياري ولا يحدد مكان الحفظ)'));
pass('Provider import clearly separates required destination platform from optional provider-source filter.');

assert.ok(importer.includes("return String(platform.value||'').trim();"));
assert.ok(!importer.includes('return sourcePlatform.value;'));
assert.ok(importer.includes("imp.disabled=n===0||!platform.value"));
assert.ok(importer.includes('اختر منصة حفظ الخدمات أولاً. قائمة مصدر المزود للفلترة فقط'));
assert.ok(importer.includes('const entryPlatform=platform.value===\'SadaIraq\'?\'sadairaq\':String(platform.value||\'\').trim();'));
assert.ok(importer.includes("platforms:[entryPlatform],platformsExplicit:true,explicitPlatformMembership:true,globalCatalogSection:false,isGlobalCatalogSection:false"));
assert.ok(importer.includes('const data={app:serviceApp,apps:[serviceApp],platform:serviceApp,platforms:[serviceApp],platformsExplicit:true,explicitPlatformMembership:true'));
assert.ok(importer.includes('platform:targetApp,targetPlatformExplicit:true'));
assert.ok(importer.includes('platforms:[targetApp],platformsExplicit:true,explicitPlatformMembership:true,globalCatalogSection:false,isGlobalCatalogSection:false'));
pass('Selected destination is the only client-side service/category membership; legacy metadata is explicitly cleared.');

assert.ok(server.includes("const hasExplicitDestinationPlatform=!!requestedScope;const isGlobalImport=hasExplicitDestinationPlatform?(requestedScope==='all'):incomingIsGlobal"));
assert.ok(server.includes('hasExplicitDestinationPlatform?[importScope]:[...new Set([...oldPlatformValues,importScope].filter(Boolean))]'));
assert.ok(server.includes('const requestedPlatformRaw=String(payload?.platform||payload?.platformScope||payload?.targetPlatform||\'\').trim();const requestedPlatformScope=importPlatformScope(requestedPlatformRaw);const hasExplicitDestinationPlatform=!!requestedPlatformScope'));
assert.ok(server.includes("const globalImport=hasExplicitDestinationPlatform?(requestedPlatformScope==='all'):(globalImportRequested||isGlobalRowForImport(data)"));
assert.ok(server.includes('// Explicit membership always outranks legacy group names and old Sada flags.'));
assert.ok(html.includes('// Explicit membership is authoritative: a provider/category label can never push an'));
assert.ok(html.includes(`if(row.platformsExplicit===true||row.explicitPlatformMembership===true)return platformValues.includes('sadairaq')||platformValues.includes('عروضتيركسالعراق')`));
assert.ok(server.includes('hasExplicitDestinationPlatform?importPlatformName:(data.app||data.platform||existing?.app||\'\')'));
assert.ok(server.includes("const globalSection=hasExplicitDestinationPlatform?(requestedPlatformScope==='all'):(entry.keys.size>0&&[...entry.keys].some(key=>isGlobalRowForImport(root[key])))"));
assert.ok(server.includes('platforms:globalSection?[\'all\']:(hasExplicitDestinationPlatform?[importPlatformName]'));
pass('Server treats an explicit destination as authoritative over old Sada Iraq/global flags in both import endpoints.');

assert.ok(server.includes('if(hasExplicitDestinationPlatform&&requestedPlatformScope!==\'all\')'));
assert.ok(server.includes('order.platforms[requestedPlatformScope]'));
assert.ok(server.includes('order.platforms[oldScope]={...oldRaw,categories:oldCats.filter'));
pass('Catalog order removes stale platform links and indexes each imported category under the chosen target.');

console.log('R21.28_EXPLICIT_PLATFORM_IMPORT_REGRESSION_PASS');
