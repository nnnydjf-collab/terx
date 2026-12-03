'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
const server = read('server.js');
const backups = read('catalog-backup.js');
const assets = JSON.parse(read('bundled-assets.json'));

// Free-service groups remain durable while empty, until an explicit deletion.
assert.match(server, /adminManagedSection:true,keepEmptySection:true,emptySectionExplicitConsent:true/);
assert.match(server, /patch\['adminFreeServiceGroups\/'\+groupId\]=group/);
assert.match(server, /groups:Object\.entries\(groupsRoot\)\.filter\(\(\[,g\]\)=>g&&g\.deleted!==true\)/);
assert.match(html, /قسم محفوظ · فارغ/);
assert.match(html, /يبقى القسم ظاهرًا حتى لو كان فارغًا/);

// Admin has both provider-price sort directions and sort uses supplier price, not free customer price.
assert.match(html, /أقل سعر لدى المزود أولاً/);
assert.match(html, /أعلى سعر لدى المزود أولاً/);
assert.match(html, /sortSelect\.add\(new Option\('أقل سعر لدى المزود أولاً','priceAsc'\)\)/);
assert.match(html, /sortSelect\.add\(new Option\('أعلى سعر لدى المزود أولاً','priceDesc'\)\)/);
assert.match(html, /supplierRate\(a\)-supplierRate\(b\)/);

// Deletion paths remove data and references, persist tombstones, and read back Firebase.
assert.match(server, /addFreeServiceDeletion\(settingsNext,key,row,'admin-section-delete'\)/);
assert.match(server, /remotePatch\['settings\/catalogDeletedFreeServices'\]=settingsNext\.catalogDeletedFreeServices\|\|\{\}/);
assert.match(server, /firebaseGetJson\('settings\/catalogDeletedFreeServices',12000\)/);
assert.match(server, /ما زالت خدمة مجانية محذوفة موجودة في Firebase/);
assert.match(server, /لم يُحفظ سجل منع استعادة الخدمة المجانية/);
assert.match(server, /patch\['adminFreeServiceGroups\/'\+groupId\]=null/);
assert.match(server, /patch\['adminFreeServices\/'\+key\]=null/);
assert.match(server, /settings\/catalogDeletedFreeServices/);
assert.match(server, /writeJSON\('free_services\.json',clean\);ADMIN_FREE_SERVICES_READY=true;ADMIN_FREE_SERVICES_SYNC_AT=Date\.now\(\);\s*try\{invalidateBestSellerCache\(\)\}catch/);
assert.match(backups, /catalogDeletedFreeServices/);
assert.match(backups, /deletedFreeIdentities/);
assert.match(server, /patch\['services\/'\+serviceKey\]=null/);
assert.match(server, /بقي مرجع للخدمة المحذوفة داخل ترتيب الكتالوج/);

// Platform logos are bundled locally and served with immutable, versioned caching.
for (const key of [
  '/platform-icons/instagram.svg', '/platform-icons/tiktok.svg',
  '/platform-icons/facebook.svg', '/platform-icons/youtube.svg',
  '/platform-icons/telegram.svg', '/platform-icons/twitter.svg',
  '/platform-icons/snapchat.svg', '/platform-icons/whatsapp.svg',
  '/platform-icons/linkedin.svg', '/platform-icons/other.svg',
  '/sadairaq-app-logo.webp'
]) assert.ok(assets[key] && typeof assets[key].base64 === 'string' && assets[key].base64.length > 20, `missing bundled asset ${key}`);
assert.match(server, /const bundled=bundledAssetRecord\(p\)/);
assert.match(server, /public, max-age=31536000, immutable/);
assert.match(html, /function platformLogoForOrder\(value\)/);
assert.match(html, /\/platform-icons\//);

// Order cards use actual metrics, keep unknown starting count explicit, and do not auto-submit a repeat.
assert.match(html, /stat\('عدد البداية',numberText\(metrics\.start\)\)/);
assert.ok(html.includes("stat('عدد البداية',numberText(metrics.start))"), 'starting count uses the provider metric');
assert.ok(html.includes("'غير متوفر'"), 'unknown data has a clear fallback');
assert.match(html, /sada-order-progress-ring/);
assert.match(html, /sada-order-description/);
assert.match(html, /طلب نفس الخدمة/);
const repeatStart = html.indexOf("repeat.addEventListener('click',async()=>");
assert.ok(repeatStart > 0, 'repeat-order control exists');
const repeatEnd = html.indexOf("actions.appendChild(repeat);", repeatStart);
const repeatCode = html.slice(repeatStart, repeatEnd);
assert.ok(repeatCode.includes('window.selectService(current)'), 'repeat action prepares current service');
assert.ok(repeatCode.includes('راجعها ثم أرسل الطلب بنفسك'), 'repeat action requires user confirmation');
assert.ok(!repeatCode.includes('submitOrder('), 'repeat action does not submit automatically');

console.log('R21.24_REGRESSION_PASS: empty groups, provider price sort, permanent deletions, bundled logos, and real order details.');
