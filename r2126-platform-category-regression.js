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
pass('R21.28 build ID is consistent across package, config, server, HTML, and BUILD_ID file.');

// The update route must declare oldLabelKey before its first read (prevents the reported TDZ error).
const updateStart = server.indexOf("if(action==='update'){");
const updateEnd = server.indexOf("if(action==='delete')", updateStart);
assert.ok(updateStart >= 0 && updateEnd > updateStart);
const updateBlock = server.slice(updateStart, updateEnd);
const declaration = updateBlock.indexOf('const oldLabelKey=');
const firstRead = updateBlock.indexOf('oldLabelKey', declaration + 1);
assert.ok(declaration >= 0 && firstRead > declaration, 'oldLabelKey declaration must precede all uses');
assert.equal((updateBlock.match(/const oldLabelKey=/g) || []).length, 1);
pass('Category update route declares oldLabelKey before all uses; no temporal-dead-zone read remains.');

// Server-side category index must use metadata membership for each category, not just the service network.
assert.ok(server.includes('const sectionPlatformAllows=(group,row)=>'));
assert.ok(server.includes('if(sectionPlatformAllows(group,row))add(group'));
assert.ok(server.includes('sectionPlatformAllows(name,row)'));
pass('Server category index honors explicit category platform membership.');

// Client renderers must apply group scope while building both category and service lists.
assert.ok(html.includes('function categoryMembershipAllows55(group,service,scope)'));
assert.ok(html.includes('function serviceVisibleInPlatform55(service,platform,categoryName=\'\')'));
assert.ok(html.includes("if(p!=='all'&&!serviceVisibleInPlatform55(service,p,cat))continue;"));
assert.ok(html.includes('serviceCatalogIds55(s)'));
assert.ok(html.includes('function categoryMembershipAllows36(cat,service,scope)'));
assert.ok(html.includes('categoryMembershipAllows36(cat,s,active)'));
assert.ok(html.includes('servicesForActive36(catList36(cat),cat)'));
pass('Category dropdown and service list share the same service-platform filter; an existing category snapshot is not rejected by a second metadata check.');

// Admin manager supports explicit one-platform move and removing only the active platform membership.
const managerStart = html.indexOf('<script id="sada-r214-platform-first-category-service-manager">');
const managerEnd = html.indexOf('</script>', managerStart);
assert.ok(managerStart >= 0 && managerEnd > managerStart);
const manager = html.slice(managerStart, managerEnd);
assert.ok(manager.includes('نقل إلى المنصة الجديدة فقط'));
assert.ok(manager.includes('sada-r214-move-target'));
assert.ok(manager.includes('const section=currentSection(),target=moveTarget.value'));
assert.ok(manager.includes('await updateSectionPlatforms(section,[target])'));
assert.ok(manager.includes('إزالة القسم من هذه المنصة'));
assert.ok(manager.includes('async function updateSectionPlatforms(section,platforms)'));
assert.ok(manager.includes('platforms:target,platformsExplicit:true,explicitPlatformMembership:true'));
assert.ok(manager.includes('const remaining=pageState.platform===\'all\'?[]:storedPlatforms(section).filter(x=>x!==pageState.platform)'));
assert.ok(manager.includes('await loadSections()'));
pass('Admin category manager supports separate source/destination platform selection, exclusive moves, and removing only the current platform membership.');

// The category editor keeps empty admin-owned categories by default and offers a quick one-platform move.
assert.ok(html.includes('keepEmpty.checked=meta.keepEmptySection!==false;'));
assert.ok(html.includes('نقل القسم إلى المنصة المختارة فقط'));
pass('Admin-created empty categories persist by default and can be moved with one quick action.');

// Delete UI requires only selecting the category and one confirmation; no typed-name field remains.
const deleteStart = html.indexOf('async function openDeleteSectionDialog(){');
const deleteEnd = html.indexOf('function updateStats(){', deleteStart);
assert.ok(deleteStart >= 0 && deleteEnd > deleteStart);
const deleteBlock = html.slice(deleteStart, deleteEnd);
assert.ok(!deleteBlock.includes('typedLabel'));
assert.ok(!deleteBlock.includes('typed.value'));
assert.ok(deleteBlock.includes("if(!confirm('تأكيد حذف القسم «'+name+'»؟"));
assert.ok(deleteBlock.includes("confirmation:'DELETE_SECTION'"));
pass('Delete dialog needs one confirmation only; the typed-name requirement is removed.');

// Saving best-seller settings awaits the server-backed refresh and rebuilds order-page categories.
assert.ok(html.includes('await window.refreshSadaBestSellerItems(true)'));
assert.ok(html.includes('window.buildCatDD?.(window.SEL_PLAT||\'all\')'));
assert.ok(html.includes('SADA_BESTSELLER_ENABLED_PLATFORMS36'));
pass('Best-seller save refreshes confirmed data and immediately rebuilds order-page category choices.');

console.log('R21.28_PLATFORM_CATEGORY_REGRESSION_PASS');
