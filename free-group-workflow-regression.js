'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
function extractBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `missing ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  assert.notEqual(end, -1, `missing ${endMarker}`);
  return source.slice(start, end);
}

// Provider duration is a pass-through only: no fallback or invented time is allowed.
const timeHelper = extractBetween(server, 'function providerServiceTime(row){', '\n}\n\nfunction normalizeProviderServices') + '\n}';
const providerServiceTime = vm.runInNewContext(`(${timeHelper})`);
assert.equal(providerServiceTime({ average_time: ' 2–4 hours ' }), '2–4 hours');
assert.equal(providerServiceTime({ avg_time: { label: 'about 3 hours' } }), 'about 3 hours');
assert.equal(providerServiceTime({ delivery_time: '1 day' }), '1 day');
assert.equal(providerServiceTime({ name: 'No provider time field' }), '');

// UI follows the requested sequence and exposes provider catalog, manual Service ID and quantity modes.
const ui = extractBetween(html, '<script id="sada-free-services-22">', '</script>');
for (const needle of [
  'إنشاء قسم جديد', 'اسم القسم الذي سيظهر للمستخدم', 'اختر المنصة أو المنصات',
  'فتح القسم واسترداد الخدمات', 'اختر المزود الذي ستسترد منه الخدمات',
  'استرداد خدمات المزود للقسم', 'أدخل Service ID كما يظهر عند المزود',
  'تعيين كمية موحدة لكل الخدمات المحددة', 'الحد الأدنى', 'الحد الأعلى',
  'محاولتان لكل حساب خلال 24 ساعة', 'save-group-bulk'
]) assert.ok(ui.includes(needle), `free-service wizard missing: ${needle}`);
assert.ok(ui.includes("['SadaIraq','عروض تيركس العراق']"));
assert.ok(ui.includes("['Linkedin','لينكدإن'],['Other','أخرى']"));

// The server creates an empty named section, then uses its selected multi-platform scopes for service membership.
const createRoute = extractBetween(server, "if(p==='/api/admin/free-service-groups'&&req.method==='POST'){", "// Administrator-managed free offers are isolated");
assert.ok(createRoute.includes('withCatalogMutationLock'));
assert.ok(createRoute.includes('adminManagedSection:true'));
assert.ok(createRoute.includes('keepEmptySection:true'));
assert.ok(createRoute.includes('emptySectionExplicitConsent:true'));
assert.ok(createRoute.includes('platformsExplicit:true'));
assert.ok(createRoute.includes("patch['adminFreeServiceGroups/'+groupId]=group"));
assert.ok(createRoute.includes("patch['categoryMeta/'+metaKey]"));

const bulkStart = server.indexOf("if(action==='save-group-bulk'){");
assert.notEqual(bulkStart, -1);
const bulkEnd = server.indexOf("\n\n    if(action==='save-bulk')", bulkStart);
assert.notEqual(bulkEnd, -1);
const bulk = server.slice(bulkStart, bulkEnd);
assert.ok(bulk.includes('return withCatalogMutationLock(async()=>{'));
assert.ok(bulk.includes('await ensureLocalServiceCatalogSeeded()'));
assert.ok(bulk.includes('await ensureAdminFreeServicesDurable({refresh:true})'));
assert.ok(bulk.includes('freeGroupId'));
assert.ok(bulk.includes('freeGroupPlatforms:platforms'));
assert.ok(bulk.includes('platformsExplicit:true'));
assert.ok(bulk.includes('explicitPlatformMembership:true'));
assert.ok(bulk.includes('categoryMembershipsExplicit:true'));
assert.ok(bulk.includes('perAccountLimit:ADMIN_FREE_SERVICES_DEFAULT_LIMIT'));
assert.ok(bulk.includes('limitHours:ADMIN_FREE_SERVICES_DEFAULT_HOURS'));
assert.ok(bulk.includes('min<providerMin'));
assert.ok(bulk.includes('max>providerMax'));
assert.ok(bulk.includes("firebaseWriteJson('adminFreeServiceGroups/'+groupId"));
assert.ok(!bulk.includes("firebaseWriteJson('adminFreeServiceGroups',groupRoot"));
assert.ok(bulk.includes("String(row.freeGroupId||'')===groupId"), 'duplicate supplier service should be rejected only within the same group');
assert.ok(bulk.includes('providerServiceTime(found)'));

// Provider time reaches the public projection; free services do not receive an invented default speed.
const projection = extractBetween(server, 'function publicCatalogServiceRow(row,key=\'\'){', '\nfunction ');
assert.ok(projection.includes("'averageTime'"));
const customerDetails = extractBetween(html, 'function choose20(s){', '\n  function discount20FromUser');
assert.ok(customerDetails.includes("if(providerTime)serviceFacts.push(['متوسط وقت المزود',providerTime])"));
assert.ok(customerDetails.includes("else if(!(s.adminFreeService===true||s.free===true))serviceFacts.push(['السرعة',s.speed||'24-48h'])"));

assert.ok(pkg.scripts.test.includes('tests/inline-script-syntax.js'));
assert.ok(pkg.scripts.test.includes('tests/free-group-workflow-regression.js'));
console.log('PASS free-service group wizard: create-first workflow, multiple platforms, provider/manual imports, common/individual limits, shared 2-per-24h policy, provider time pass-through, customer display, Firebase path verification and per-group duplicate handling.');
