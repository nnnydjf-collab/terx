'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const server=fs.readFileSync('server.js','utf8');
const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));
const vm=require('node:vm');

// The quick-actions button must not reuse the legacy WhatsApp DOM id or inline handler.
assert.match(html,/<button id="sada-quick-fab"[^>]*aria-expanded="false"/);
assert.equal((html.match(/id="sada-quick-fab"/g)||[]).length,1);
assert.doesNotMatch(html,/<button id="wa-float"/);
assert.match(html,/function pinCustomerSupport\(\)[\s\S]*?\$\('wa-float'\)/);
assert.match(html,/const fab=document\.getElementById\('sada-quick-fab'\);if\(fab&&!fab\.dataset\.sadaQuickBound\)/);
assert.match(html,/<script id="sadairaq-r2138-quick-menu-reference-layout"/);
assert.match(html,/sada-quick-overlay/);
assert.match(html,/backdrop-filter:blur\(15px\)/);
assert.match(html,/sada-quick-label/);
assert.match(html,/flex-direction:column;align-items:flex-start/);
assert.match(html,/\#sada-quick-fab\[aria-expanded=\"true\"\] \.sada-fab-plus\{transform:rotate\(45deg\)/);
assert.doesNotMatch(html,/sada-quick-close/); // The FAB itself becomes the X; no overlapping second close button.
assert.match(html,/aria-label','إغلاق قائمة الخدمات السريعة/);
assert.doesNotMatch(html,/اختصارات تيركس العراق/);
assert.match(html,/function telegramUrl\(\)/);
assert.match(html,/function openTelegram\(\)/);
assert.match(html,/قائمة الاختصارات/);
assert.match(html,/https:\/\/youtube\.com\/channel\/UCV6kBIpbe72BP0EZwDu1wEQ/);
assert.match(html,/https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.sadairaq\.app/);
assert.match(html,/route\('order'\)/);
assert.match(html,/route\('wallet'\)/);


// R21.39: customer-facing catalog sync status must stay silent while cache refresh continues.
const bannerHandler=html.match(/function setBanner\(show,text\)\{[\s\S]*?\n \}/);
assert.ok(bannerHandler,'catalog sync state handler should remain present');
assert.match(bannerHandler[0],/SADA_CATALOG_SYNC_STATE/);
assert.match(bannerHandler[0],/existing\.remove\(\)/);
assert.doesNotMatch(bannerHandler[0],/createElement\('div'\)|insertAdjacentElement|prepend\(/);
assert.match(html,/#sada-catalog-sync-banner\{display:none!important/);
assert.match(html,/refreshServer\(true\)/);
assert.match(html,/تعذر تأكيد بيانات الخدمة حالياً؛ لم يتم إرسال الطلب/);
assert.doesNotMatch(html,/نعرض الأقسام والخدمات المحفوظة فوراً، ونتحقق من الأسعار الحالية؛ لن يُرسل طلب بسعر قديم/);
// Developer page is concise, keeps the actual key-management IDs and hides technical diagnostics.
assert.match(html,/sada1551-guide-head/);
assert.match(html,/sada1551-guide-steps/);
assert.match(html,/عرض مثال الربط والعمليات المتاحة/);
assert.match(html,/X-API-Key/);
assert.match(html,/page\.querySelector\('\.sada1551-api-tools'\)\?\.remove\(\)/);
assert.match(html,/page\.querySelector\('\.sada1551-api-endpoints'\)\?\.remove\(\)/);
assert.match(html,/نسخ الدليل/);

// Browser cache is only a rendering accelerator. Aged cache blocks new orders until a fresh read succeeds.
assert.match(html,/indexedDB\.open\(DB_NAME,1\)/);
assert.match(html,/sadairaq_catalog_cache_v1/);
assert.match(html,/usable=cache\?\.schema===1&&cachedRows\.length>0&&Number\.isFinite\(cacheAge\)&&cacheAge>=0/);
assert.match(html,/warmOrderCatalog/);
assert.match(html,/MAX_STALE_MS=5\*60\*1000/);
assert.match(html,/REFRESH_MS=5\*60\*1000/);
assert.match(html,/window\.SADA_CATALOG_CACHE_STALE===true/);
assert.match(html,/لم يتم إرسال الطلب/);
assert.match(html,/window\.SADA_CATALOG_LAST_SNAPSHOT_DATA=data/);

// Server refreshes the Firebase source of truth periodically, and keeps last committed files on failures.
assert.match(server,/async function ensureLocalServiceCatalogSeeded\(forceRefresh=false\)/);
assert.match(server,/if\(CATALOG_FIREBASE_READY&&!forceRefresh\)/);
assert.match(server,/const refreshed=await ensureLocalServiceCatalogSeeded\(true\)/);
assert.match(server,/SADA_CATALOG_REFRESH_INTERVAL_MS/);
assert.match(server,/last committed local catalog was kept/);
assert.match(server,/catalogDeletedSections/);
assert.equal(pkg.buildId,fs.readFileSync('BUILD_ID.txt','utf8').trim());
assert.ok(pkg.buildId.includes('R21.48-PUBLIC-CAPTCHA-SESSION-RESTORE-FIX-AR-'));
assert.match(server,/function isPaidTelegramOrder\(o=\{\}\)/);
assert.match(server,/if\(!isPaidTelegramOrder\(o\)\)return \{ok:true,primaryOk:false,delivered:false,skipped:true,paidOrder:false/);
assert.match(server,/snap\.rows\|\|\[\]\)\.filter\(row=>isPaidTelegramOrder\(row\)\)/);
assert.match(server,/admin_funded_free/);
const paidGuardSource=server.match(/function isPaidTelegramOrder\(o=\{\}\)\{[\s\S]*?\n\}/)?.[0];
assert.ok(paidGuardSource,'paid-order notification guard must exist as a complete function');
const isPaidTelegramOrder=vm.runInNewContext(paidGuardSource+'\nisPaidTelegramOrder');
assert.equal(isPaidTelegramOrder({chargeUsd:0.48,totalIQD:600,paymentStatus:'paid',billingMode:'user'}),true);
assert.equal(isPaidTelegramOrder({chargeUsd:0,totalIQD:0,free:true}),false);
assert.equal(isPaidTelegramOrder({chargeUsd:0,totalIQD:0,serviceKind:'admin_funded_free'}),false);
assert.equal(isPaidTelegramOrder({chargeUsd:1,totalIQD:1250,billingMode:'admin-test'}),false);
assert.equal(isPaidTelegramOrder({chargeUsd:1,totalIQD:1250,paymentStatus:'pending'}),false);
assert.equal(isPaidTelegramOrder({chargeUsd:0,totalIQD:0,paymentStatus:'unpaid'}),false);
console.log('R21.39_REGRESSION_PASS: dedicated isolated FAB uses vertical blurred menu; cached catalog is displayed immediately with live refresh and stale-price guard; Telegram automatic order notices are paid-only.');


// R21.40: canonical catalog index collapses formatting-only variants without mutating Firebase rows.
assert.ok(html.includes('sada-r2140-catalog-dedupe-and-ui-stability'));
assert.ok(html.includes('sada-r2140-startup-hidden'));
assert.doesNotMatch(html,/setTimeout\(\(\)=>\{[\s\S]{0,180}nav\('order'\)/,'final user landing route must not be deferred after showing the old home page');
assert.match(html,/if\s*\(CU && CU\.role !== 'admin'\) nav\('order'\)/,'user order page is selected before release of the first-paint gate');
assert.ok(html.includes('nav("admin");'));
assert.match(html,/oldLaunch\.apply\(this,arguments\);arrangeSidebar\(\);return r/,'sidebar is arranged before first render rather than shifting after login');
assert.ok(!html.includes('setTimeout(()=>nav("admin"), 150)'));
assert.ok(html.includes('#pg-api.sada1551-api-page:before'));
assert.ok(html.includes('linear-gradient(145deg,#080d22 0%,#11112e 48%,#080d1b 100%)'));
assert.ok(html.includes('function canonicalizeRows(input,metaInput,existingCats={})'));
const auditTag=html.indexOf('<script id="sada-r2140-catalog-dedupe-and-ui-stability">');
const auditBegin=html.indexOf(' const decode=window.decodeSadaCategoryLabelEarly',auditTag);
const auditEnd=html.indexOf(' function apply(force=false){',auditBegin);
assert.ok(auditTag>=0&&auditBegin>auditTag&&auditEnd>auditBegin,'catalog audit script is complete');
const auditSource=html.slice(auditBegin,auditEnd);
const canonicalizeRows=new Function('window',auditSource+'; return canonicalizeRows;')({decodeSadaCategoryLabelEarly:v=>String(v??'')});
const sampleRows=[
 {fbKey:'a',name:'🎁 عروض رأس السنة 🎁',providerId:'p1',providerServiceId:'101',app:'Facebook',groups:['فيسبوك | متابعين 2026/11/10'],price:1250,min:5,max:100,description:'متابعين حقيقيين',source:'smmparty'},
 {fbKey:'b',name:'_عروض_رأس_السنة_',providerId:'p1',providerServiceId:'999',app:'Facebook',groups:['فيسبوك_متابعين_2026-11-10'],price:1250,min:5,max:100,description:'متابعين حقيقيين',source:'smmparty'},
 {fbKey:'c',name:'عروض رأس السنة',providerId:'p1',providerServiceId:'102',app:'Facebook',groups:['فيسبوك | متابعين 2026/11/10'],price:1400,min:5,max:100,description:'متابعين حقيقيين',source:'smmparty'},
 {fbKey:'d',name:'خدمة مجانية',providerId:'p1',providerServiceId:'103',app:'Facebook',groups:['فيسبوك'],price:0,min:1,max:10,adminFreeService:true,source:'free'},
 {fbKey:'e',name:'🎁 عروض رأس السنة 🎁',providerId:'p1',providerServiceId:'101',app:'Facebook',groups:['فيسبوك | متابعين 2026/11/10'],price:1900,min:5,max:100,description:'متابعين حقيقيين',source:'smmparty'},
 {fbKey:'f',name:'🎁 عروض رأس السنة 🎁',providerId:'p1',providerServiceId:'101',app:'Facebook',groups:['فيسبوك | متابعين 2026/11/10'],price:1250,min:5,max:100,description:'متابعين حقيقيين',source:'smmparty'}
];
const sampleMeta={
 'one':{name:'فيسبوك | متابعين 2026/11/10',platforms:['Facebook'],serviceKeys:['a']},
 'two':{name:'فيسبوك_متابعين_2026-11-10',platforms:['Facebook'],serviceKeys:['b']},
 'empty':{name:'قسم فارغ',adminManagedSection:true,keepEmptySection:true,platforms:['Facebook']}
};
const normalized=canonicalizeRows(sampleRows,sampleMeta,{});
assert.equal(normalized.rows.length,5,'different service prices remain visible; only exact same-ID exact-detail duplicates collapse');
assert.equal(normalized.duplicateCount,1);
assert.ok(normalized.rows.some(x=>String(x.name||'').includes('🎁')),'display names preserve emojis');
assert.equal(normalized.rows.filter(x=>String(x.providerServiceId)==='999').length,1,'different supplier service IDs remain distinct');
assert.ok(normalized.rows.some(x=>x.adminFreeService===true),'free-service flag survives');
assert.ok(normalized.rows.some(x=>Number(x.price)===1400)&&normalized.rows.some(x=>Number(x.price)===1900),'changed prices remain distinct');
assert.ok(Object.keys(normalized.categories).some(x=>x.includes('فيسبوك متابعين 2026 11 10')),'equivalent category labels collapse to one display name');
assert.ok(Object.keys(normalized.categories).includes('قسم فارغ'),'admin-managed empty sections remain');
assert.deepEqual(sampleRows.map(x=>x.fbKey),['a','b','c','d','e','f'],'Firebase input rows are never mutated');
console.log('R21.40_CATALOG_UI_REGRESSION_PASS: normalized labels, safe duplicate suppression, price preservation, managed empty sections, startup gate and API background verified.');

// R21.43: quick menu stays fixed without internal scrolling; user wallet badge and Arabic typography stay readable.
assert.match(html,/sada-quick-overlay[\s\S]*?position:fixed/);
assert.match(html,/overflow:hidden!important/);
assert.match(html,/sada-wallet-chip-label/);
assert.match(html,/رصيدك/);
assert.match(html,/Noto Sans Arabic/);
assert.match(html,/طلباتي|سجل طلباتي/);
console.log('PASS: R21.46 wallet badge, Arabic typography and fixed non-scroll quick menu guards.');


// R21.46: preserve emoji in display labels, keep different provider IDs, and dedupe only exact same-ID records.
assert.match(html,/Display normalization must preserve emoji/);
assert.match(html,/providerServiceId\+'\|'\+content|Only the same provider \+ service ID \+ identical offer data is a duplicate/);
assert.match(server,/const upstreamPayload=action==='catalog'\?\{\.\.\.payload,action:'services'\}:payload/,'internal catalog action must call the standard upstream services action');
assert.match(server,/if\(serviceMapKey\(key\)&&hasNameAndPrice\(value\)\)/,'provider services keyed by service ID must be normalized');
assert.match(server,/usersCountSource='local-ledger'/);
assert.match(server,/usersCountSource,orders:orders\.length/);
assert.doesNotMatch(server,/userCountSource=/,'dashboard user count source must use one consistent variable');
assert.match(html,/providerCategoryExtras36=Array\.isArray\(d\?\.categories\)\?d\.categories:\[\]/);
assert.match(html,/providerCategoryExtras36/);
assert.match(html,/pageSize=150/,'provider importer paginates instead of truncating the returned service list');

// Execute the actual provider normalizer against common list and nested ID-map responses.
const helperStart=server.indexOf('function providerCategoryValueName');
const helperEnd=server.indexOf('function providerActionSucceeded',helperStart);
assert.ok(helperStart>=0&&helperEnd>helperStart,'provider category/service normalizers are present');
const normalizeContext={
  normalizeCatalogLabel:v=>String(v??'').normalize('NFKC').toLocaleLowerCase('ar').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/\p{Extended_Pictographic}/gu,'').replace(/[^\p{L}\p{N}]+/gu,''),
  providerServiceName:(row,id)=>String(row.name||row.service_name||id),
  providerServiceDescription:row=>String(row.description||row.desc||''),
};
vm.runInNewContext(server.slice(helperStart,helperEnd)+'\nthis.__normalizeProviderServices=normalizeProviderServices;this.__providerCategoryCatalog=providerCategoryCatalog;',normalizeContext);
const providerPayload={
  categories:[{id:1,name:'Instagram'},{id:2,name:'TikTok'},{id:3,name:'يوتيوب'}],
  data:{
    Instagram:{
      '1001':{name:'🎁 متابعين انستغرام',rate:'0.2',min:10,max:100},
      '1002':{service_id:'1002',name:'إعجابات انستغرام',rate:'0.3',category_id:1,min:5,max:500}
    },
    TikTok:[{service:'2001',name:'مشاهدات تيك توك',rate:'0.4',category_id:2,min:100,max:10000}],
    Extra:{'3001':{name:'خدمات يوتيوب',rate:'0.7',category_id:3,min:10,max:1000}}
  }
};
const providerCategories=normalizeContext.__providerCategoryCatalog(providerPayload,[]);
const providerIdMap=new Map(providerCategories.filter(x=>x.id).map(x=>[String(x.id),String(x.name)]));
const providerRows=normalizeContext.__normalizeProviderServices(providerPayload,providerIdMap);
assert.equal(providerRows.length,4,'nested provider ID maps and list records are all normalized');
assert.deepEqual([...providerRows].map(x=>String(x.service)).sort(),['1001','1002','2001','3001']);
assert.ok(providerRows.some(x=>x.name.includes('🎁')),'service emoji is retained in normalized provider rows');
assert.ok(providerRows.some(x=>x.categories.includes('Instagram')),'numeric category IDs resolve to the category directory');
assert.ok(providerRows.some(x=>x.categories.includes('TikTok')),'category hint is preserved for grouped provider responses');
assert.ok(providerCategories.some(x=>x.name==='يوتيوب'),'all provider directory categories are surfaced');

const groupedProviderPayload={groups:{Instagram:[{service:'5101',name:'متابعين انستا',rate:'0.2'},{service:'5102',name:'إعجابات انستا',rate:'0.3'}],TikTok:[{service:'6101',name:'مشاهدات تيك توك',rate:'0.4'}]}};
const groupedRows=normalizeContext.__normalizeProviderServices(groupedProviderPayload);
const groupedCategories=normalizeContext.__providerCategoryCatalog(groupedProviderPayload,groupedRows);
assert.equal(groupedRows.length,3,'grouped provider services are fully flattened');
assert.deepEqual([...groupedRows].map(x=>String(x.service)).sort(),['5101','5102','6101']);
assert.deepEqual([...groupedCategories].map(x=>x.name).sort(),['Instagram','TikTok'],'group wrappers become categories, not service names');
assert.equal(groupedCategories.find(x=>x.name==='Instagram').count,2);
assert.equal(groupedCategories.find(x=>x.name==='TikTok').count,1);

const manyProviderRows=Array.from({length:3205},(_,i)=>({service:String(700000+i),name:'خدمة اختبار '+i,rate:'0.25',min:1,max:1000,category:'فيسبوك'}));
const manyNormalized=normalizeContext.__normalizeProviderServices({services:manyProviderRows});
assert.equal(manyNormalized.length,3205,'provider normalizer does not truncate catalogs above 3000 services');
console.log('R21.46_PROVIDER_CATALOG_EMOJI_STATS_PASS: emojis preserved, service IDs not collapsed, nested provider maps and multiple category sources retained, catalog action mapped to upstream services, and dashboard stats variable fixed.');


// Inherited R21.52 server-authorized dashboard, category, service-settings, restore, wallet and typography checks.
(()=>{
const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const server=fs.readFileSync('server.js','utf8');
const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));
const cfg=JSON.parse(fs.readFileSync('config.json','utf8'));
const id=fs.readFileSync('BUILD_ID.txt','utf8').trim();
assert.equal(pkg.buildId,id,'package build id is synchronized');
assert.equal(cfg.buildId,id,'config build id is synchronized');
assert.ok(server.includes("const BUILD_ID = '"+id+"'"),'server build id is synchronized');
assert.ok(html.includes('name="sada-build-id" content="'+id+'"'),'HTML build id is synchronized');
const stats=html.match(/async function loadAdmStats1603\(\)\{[\s\S]*?\n  \}\n  async function checkPendingPays1603/);
assert.ok(stats,'admin stats loader exists');
assert.match(stats[0],/api1603\('\/api\/admin\/dashboard'\)/,'stats use the authenticated server-side Firebase route');
assert.doesNotMatch(stats[0],/DB\.ref\(['"](?:users|orders)['"]\)\.once\(['"]value['"]\)/,'stats never read protected collections through the browser SDK');
assert.match(server,/firebaseGetJson\('orders',12000\)/,'server dashboard reads the complete orders collection');
assert.match(server,/source:'local-ledger-preview'/,'cold dashboard requests can render a clearly-marked local preview immediately');
assert.match(server,/stale:!fresh\|\|needsRetry\|\|ADMIN_DASHBOARD_CACHE\.value\.stale===true/,'stale or partial dashboard snapshots remain marked uncertain while Firebase refresh retries');
assert.match(server,/ADMIN_DASHBOARD_RETRY_AFTER/,'failed background refreshes use a retry backoff rather than hammering Firebase');
assert.match(server,/ordersApproximate:!ordersReadOk/,'order metrics are identified as approximate when Firebase cannot be read');
assert.match(html,/id="a-us">—<\/div>[\s\S]*?id="a-or">—<\/div>[\s\S]*?id="a-rv">—<\/div>[\s\S]*?id="a-pn">—<\/div>/,'dashboard starts with unavailable markers instead of false zeroes');
assert.match(stats[0],/لم نعرض أصفاراً وهمية/,'stats preserve last confirmed values on errors');
assert.match(stats[0],/const fullyConfirmed=!next\.stale&&!next\.usersApproximate/,'only fully confirmed dashboard values are persisted as browser snapshots');
assert.match(stats[0],/SADA_DASHBOARD_REFRESH_TIMER__/,'stale dashboard previews poll the API until a fresh result is committed');
assert.match(html,/sadairaq_admin_dashboard_v2155/,'R21.55 does not trust an older browser snapshot created before live diagnostic flags existed');
assert.match(stats[0],/هذه أرقام محلية تقديرية وليست أرقام Firebase مؤكدة/,'local fast preview is explicitly labeled as approximate');
assert.match(html,/فحص اتصال Firebase الآن/,'dashboard exposes a direct live Firebase connectivity diagnostic action');
assert.match(html,/api1603\('\/api\/admin\/database\/status'\)/,'dashboard diagnostic checks a real authenticated Firebase read endpoint');
assert.match(html,/SADA_R10_SEED_CATALOG_CACHE=function\(snapshot\)/,'R10 accepts browser cached catalog');
assert.match(html,/SADA_R10_SEED_CATALOG_CACHE\?\.\(snapshot\)/,'IndexedDB cache seeds R10 last-good fallback');
assert.match(html,/SADA_CATALOG_LAST_GOOD_FALLBACK/,'catalog snapshot can fall back to verified last-good data');
assert.match(html,/sada-r2149-category-picker-stability/,'category picker stale-state repair is installed');
assert.match(html,/document\.addEventListener\('click',[\s\S]*?\},true\);/,'capture-phase category listener survives the option handler stopPropagation');
assert.match(html,/sadaCategoryKey/,'service dropdown is tagged by its selected category');
assert.match(html,/\['settings','إعدادات الخدمات','fa-sliders'\]/,'service settings pane is present');
assert.match(html,/\/api\/admin\/pricing/,'service settings use the existing admin pricing API');
assert.match(html,/data-sada167-open-settings/,'fast service-settings shortcut exists');
assert.match(html,/id="tb-bal-val"/,'wallet balance target id is preserved');
assert.match(html,/sada-wallet-chip-v2157/,'wallet chip receives the Arabic-only integrated premium redesign');
assert.match(html,/family=IBM\+Plex\+Sans\+Arabic:wght@400;500;600;700/,'IBM Plex Sans Arabic provider-style UI font is loaded');
assert.match(html,/--sada-ui-font:'IBM Plex Sans Arabic'/,'IBM Plex Sans Arabic is the primary UI font');
assert.match(html,/font-size:18px!important;line-height:1\.85!important/,'global typography is enlarged for readability');
assert.match(html,/#pg-order \.cdd-label\{font-size:21px!important/,'customer category and service labels use larger readable type');
assert.match(html,/#pg-order #svc-options \.cdd-empty\{font-size:18px!important/,'empty service-picker messages are readable and properly padded');
assert.match(html,/#adm-panel :not\(i\).*font-family:var\(--sada-ui-font\)!important/,'admin-specific legacy font overrides are superseded');
assert.match(html,/#pg-order :not\(i\).*font-family:var\(--sada-ui-font\)!important/,'ordering-page legacy font overrides are superseded');
assert.doesNotMatch(html,/Window capture runs before legacy document-level handlers/,'restore must not depend on a global capture-phase click interceptor');
assert.match(html,/button\.addEventListener\('click',event=>\{\s*event\.preventDefault\(\);\s*if\(button\.disabled\)return;\s*Promise\.resolve\(window\.SADAIRAQ_OPEN_SERVICE_RESTORE/,'restore action is bound directly to its own button');
assert.match(html,/window\.SADAIRAQ_OPEN_SERVICE_RESTORE=async function/,'restore button has one canonical async entry point');
assert.match(html,/قائمة المزودين بالخلفية/,'provider refresh is explicitly non-blocking after the restore dialog opens');
const restoreImporter36=html.match(/async function openCatalogImport36\([\s\S]*?window\.restoreAllServices=openCatalogImport36/);assert.ok(restoreImporter36,'canonical catalog importer exists');assert.ok(restoreImporter36[0].indexOf("openModal('رفع الخدمات والأقسام'")<restoreImporter36[0].indexOf('window.loadSmmProviders?.()'),'restore dialog mounts before provider refresh starts');assert.match(restoreImporter36[0],/providerRefresh36\.then/,'provider options reconcile after background load');assert.doesNotMatch(restoreImporter36[0],/await Promise\.race/,'provider network read cannot block opening the importer');
assert.match(html,/open\.onclick=event=>\{event\?\.preventDefault\?\.\(\);activateServicePane\('settings'\)\}/,'service settings shortcut activates directly');


console.log('PASS: inherited server-authorized instant-preview dashboard, complete order counts, restore click routing, catalog fallback, category isolation, service settings, wallet and IBM Plex Sans Arabic typography regressions.');
})();


// R21.55: ensure navigation remains a transparent wrapper around all legacy page hooks.
(()=>{
 const controller=html.match(/<script id="sadairaq-r2154-admin-navigation-preserve">([\s\S]*?)<\/script>/);
 assert.ok(controller,'R21.55 preserves the existing admin navigation chain');
 const calls=[];let release;const pending=new Promise(resolve=>{release=resolve});
 const restoreButton={dataset:{},disabled:false,listeners:{},removeAttribute(){},addEventListener(type,fn){this.listeners[type]=fn}};
 const doc={getElementById(id){return id==='sada-service-restore-main'?restoreButton:null}};
 let restoreCalls=0;
 const win={admNavTo(sub,item){calls.push([sub,item]);return sub==='orders'?pending:true;},toast(){},SADAIRAQ_OPEN_SERVICE_RESTORE(){restoreCalls++;return Promise.resolve(true)}};
 const context={window:win,document:doc,Promise,Date,Map,Object,String,console};
 vm.runInNewContext(controller[1],context,{timeout:1000});
 assert.equal(win.admNavTo.__sadaR2154PreservesLegacyChain,true,'the original admin navigation chain is wrapped, not replaced');
 const first=win.admNavTo('orders',{dataset:{sub:'orders'}}),second=win.admNavTo('orders',{dataset:{sub:'orders'}});
 assert.equal(calls.length,1,'rapid duplicate taps share the same existing navigation call');
 assert.equal(first,second,'concurrent duplicate navigation returns the same in-flight result');
 release(true);
 Promise.all([first,second]).then(async()=>{
   win.admNavTo('users',{dataset:{sub:'users'}});
   assert.deepEqual(calls.map(x=>x[0]),['orders','users'],'the original page handler still receives every supported navigation');
   let prevented=false;await restoreButton.listeners.click({preventDefault(){prevented=true}});
   assert.equal(restoreCalls,1,'restore action is bound directly to its own button');
   assert.equal(prevented,true,'restore button prevents only its own default click');
   console.log('R21.55_ADMIN_NAVIGATION_PRESERVATION_PASS: original hooks preserved, duplicate loads coalesced and restore action remains explicit.');
 }).catch(error=>{console.error('R21.55 admin navigation preservation failed:',error);process.exitCode=1});
})();

// Dashboard integration verification: exercise the actual authenticated HTTP route against
// an isolated Firebase Realtime Database REST stub, including a permission-denied fallback.
(async()=>{
 const http=require('node:http');const os=require('node:os');const path=require('node:path');const fs=require('node:fs');const crypto=require('node:crypto');const {spawn}=require('node:child_process');
 const project=process.cwd(),sessionSecret='r2154-local-integration-secret-0123456789-not-production';
 const fixture=(()=>{const users={},orders={};for(let i=1;i<=4000;i++)users['user-'+i]={username:'user-'+i,role:'user'};for(let i=1;i<=40000;i++){const pending=i%20===0;orders['order-'+i]={id:String(50000+i),user:'user-'+((i%4000)+1),status:pending?'pending':'completed',total:1000,createdAt:new Date().toISOString()};}return {users,orders,payments:{p1:{status:'pending',createdAt:new Date().toISOString()},p2:{status:'approved',createdAt:new Date().toISOString()}},settings:{statsResetAt:null}};})();
 const makeToken=()=>{const payload=Buffer.from(JSON.stringify({username:'test-admin@example.invalid',role:'admin',iat:Date.now(),sessionId:'r2154-dashboard-test'})).toString('base64url');return payload+'.'+crypto.createHmac('sha256',sessionSecret).update(payload).digest('base64url');};
 const startScenario=async(failPaths)=>{
  const db=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');const key=decodeURIComponent(u.pathname).replace(/\.json$/,'').replace(/^\/+|\/+$/g,'');if(failPaths.has(key)){res.writeHead(403,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Permission denied'}));return;}let value=key.split('/').filter(Boolean).reduce((acc,k)=>acc&&typeof acc==='object'?acc[k]:null,fixture);if(key==='users'&&u.searchParams.get('shallow')==='true'&&value&&typeof value==='object'){value={};for(const k of Object.keys(fixture.users))value[k]=true;}res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value===undefined?null:value));});
  await new Promise((resolve,reject)=>{db.once('error',reject);db.listen(0,'127.0.0.1',resolve)});const dbPort=db.address().port;
  const probe=http.createServer();await new Promise((resolve,reject)=>{probe.once('error',reject);probe.listen(0,'127.0.0.1',resolve)});const appPort=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'sada-r2154-dashboard-'));
  const childEnv={...process.env,NODE_ENV:'test',PORT:String(appPort),FIREBASE_DATABASE_URL:'http://127.0.0.1:'+dbPort,FIREBASE_ALLOW_UNAUTHENTICATED:'true',SESSION_SECRET:sessionSecret,SADA_DATA_DIR:dataDir,SADA_APP_ROOT:project,SADA_CATALOG_EMPTY_RETRY_MS:'500'};
  const launch=()=>{const proc=spawn(process.execPath,['server.js'],{cwd:project,env:childEnv,stdio:['ignore','pipe','pipe']});proc.stdout.on('data',d=>{logs+=d.toString();if(logs.length>8000)logs=logs.slice(-8000)});proc.stderr.on('data',d=>{logs+=d.toString();if(logs.length>8000)logs=logs.slice(-8000)});return proc;};
  let logs='',child=launch();
  const waitReady=async()=>{for(let i=0;i<100;i++){if(child.exitCode!==null)throw new Error('test server exited: '+logs.slice(-1500));try{const response=await fetch('http://127.0.0.1:'+appPort+'/healthz',{signal:AbortSignal.timeout(1000)});if(response.ok)return true}catch(_){}await new Promise(r=>setTimeout(r,150));}return false;};
  try{assert.ok(await waitReady(),'test server reaches /healthz');
   const base='http://127.0.0.1:'+appPort;const health=await (await fetch(base+'/healthz')).json();assert.equal(health.buildId,pkg.buildId,'health endpoint reports the exact R21.55 server build');const release=await (await fetch(base+'/api/release')).json();assert.equal(release.deploymentConsistent,true,'all server, UI, package, config, version and API adapter release markers agree');assert.equal(release.buildId,pkg.buildId,'release endpoint exposes the exact R21.55 build');
   const denied=await fetch(base+'/api/admin/dashboard');assert.equal(denied.status,403,'dashboard rejects callers without an admin session');
   const firstStarted=Date.now();const firstResponse=await fetch(base+'/api/admin/dashboard',{headers:{'x-sada-session':makeToken()}});const firstData=await firstResponse.json();const firstLatencyMs=Date.now()-firstStarted;assert.equal(firstResponse.status,200,'valid admin session reaches dashboard API');assert.equal(firstData.ok,true);assert.equal(firstData.source,'local-ledger-preview','cold start returns a clearly-labelled local preview before waiting for Firebase');assert.equal(firstData.stale,true,'cold preview is never represented as a Firebase-confirmed snapshot');assert.equal(firstData.refreshing,true,'Firebase refresh begins in the background');assert.ok(firstLatencyMs<1000,'cold dashboard preview responds in under one second');
   let data=firstData;for(let i=0;i<100&&!data.firebaseReadStatus;i++){await new Promise(r=>setTimeout(r,50));const refreshed=await fetch(base+'/api/admin/dashboard',{headers:{'x-sada-session':makeToken()}});data=await refreshed.json();}
   assert.ok(data.firebaseReadStatus,'background refresh reports per-path Firebase read status');
   if(!failPaths.size){assert.equal(data.stale,false,'successful background refresh commits confirmed Firebase statistics');assert.equal(data.source,'server-firebase+hosting-ledger');assert.equal(data.users,4000);assert.equal(data.usersApproximate,false);assert.equal(data.orders,40000);assert.equal(data.ordersApproximate,false);assert.equal(data.pendingOrders,2000);assert.equal(data.revenueIQD,38000000);assert.equal(data.pendingPayments,1);}
   else{assert.equal(data.stale,true,'a partial Firebase failure remains visibly stale instead of presenting incomplete results as confirmed');assert.equal(data.firebasePartial,true);assert.equal(data.firebaseReadStatus.users,'denied');assert.equal(data.firebaseReadStatus.orders,'denied');assert.equal(data.usersApproximate,true);assert.equal(data.ordersApproximate,true);assert.equal(data.revenueApproximate,true);assert.equal(data.pendingOrdersApproximate,true);assert.match(data.warning,/Permission denied/);}
   let restoredFromPersistent=false;
   if(!failPaths.size){
     const savedState=JSON.parse(fs.readFileSync(path.join(dataDir,'stats_state.json'),'utf8'));
     assert.equal(savedState.dashboardSnapshot.payload.users,4000,'only the confirmed Firebase snapshot is persisted');
     assert.equal(savedState.dashboardSnapshot.payload.ordersApproximate,false,'persisted dashboard data is fully confirmed');
     child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));child=launch();assert.ok(await waitReady(),'restarted test server reaches /healthz');
     const restoredResponse=await fetch(base+'/api/admin/dashboard',{headers:{'x-sada-session':makeToken()}});const restored=await restoredResponse.json();
     assert.equal(restored.restoredFromPersistent,true,'the confirmed dashboard snapshot is restored after a process restart');
     assert.equal(restored.users,4000);assert.equal(restored.orders,40000);assert.equal(restored.ordersApproximate,false);restoredFromPersistent=true;
   }
   return {healthBuild:health.buildId,firstPreviewMs:firstLatencyMs,source:data.source,users:data.users,orders:data.orders,pendingOrders:data.pendingOrders,revenueIQD:data.revenueIQD,approximate:!!data.ordersApproximate,stale:!!data.stale,restoredFromPersistent};
  }finally{child.kill('SIGTERM');db.close();try{fs.rmSync(dataDir,{recursive:true,force:true})}catch(_){}}
 };
 const good=await startScenario(new Set());
 const failed=await startScenario(new Set(['users','orders']));
 console.log('R21.59_DASHBOARD_HTTP_INTEGRATION_PASS '+JSON.stringify({successfulFirebaseRead:good,permissionDeniedFallback:failed,adminGate:'403 without admin session'}));
})().catch(error=>{console.error('R21.55 dashboard integration failed:',error);process.exitCode=1;});


// R21.58 root-cause regression coverage: one catalog owner, no startup erasure,
// bounded polling/authentication, persistent confirmed dashboard metrics, Arabic wallet.
const configR2158=JSON.parse(fs.readFileSync('config.json','utf8'));
const buildIdR2158=fs.readFileSync('BUILD_ID.txt','utf8').trim();

// Wallet: late balance writers must keep the top chip Arabic-only and numeric-only.
assert.match(html, /id="tb-bal-badge"[^>]*sada-wallet-chip-v2157/);
assert.match(html, /<span class="sada-wallet-chip-label">رصيدك<\/span><span class="sada-wallet-balance" id="tb-bal-val">0\.00<\/span>/);
assert.doesNotMatch(html, /id="tb-bal-val">\s*USD/);
assert.match(html, /const header=\$\('tb-bal-val'\);if\(header\)header\.textContent=Number\.isFinite\(amount\)\?amount\.toFixed\(2\):'0\.00'/);
assert.match(html, /linear-gradient\(125deg,rgba\(103,75,205/);
assert.match(html, /#tb-bal-badge \.sada-wallet-chip-icon i\{color:#fff/);

// Dashboard: transient background verification is not shown as a final error.
assert.match(html, /const transientRefresh=data\.stale===true&&data\.refreshing===true/);
assert.match(html, /جارٍ التحقق من الإحصائيات الحقيقية عبر Firebase…','checking'/);
assert.match(html, /!transientRefresh&&!window\.__SADA_DASHBOARD_DIAG_FLIGHT__/);
assert.match(html, /function dashboardIsConfirmed1603\(data\)/);
assert.match(html, /if\(!dashboardIsConfirmed1603\(window\.__SADA_V1603_DASHBOARD__\)\)showDashboardError/);

// Catalog: the cache is no longer polled every minute by every open customer session.
assert.match(html, /MAX_STALE_MS=5\*60\*1000,REFRESH_MS=5\*60\*1000/);
assert.match(html, /setInterval\(\(\)=>\{if\(document\.visibilityState==='visible'\)refreshStats\(\)\},300000\)/);
const cacheStartR2158=html.indexOf('<script id="sadairaq-r2137-browser-catalog-cache">');
assert.ok(cacheStartR2158>=0,'browser catalog cache layer exists');
const cacheEndR2158=html.indexOf('</script>',cacheStartR2158);
const catalogCacheScriptR2158=html.slice(cacheStartR2158,cacheEndR2158);
assert.match(catalogCacheScriptR2158, /const VERSION_CHECK_MS=25_000/);
assert.match(catalogCacheScriptR2158, /fetch\('\/api\/catalog\/version'/);
assert.match(catalogCacheScriptR2158, /const periodic=\(\)=>\{[^}]*checkCatalogVersion\(false\)/);
assert.doesNotMatch(catalogCacheScriptR2158.match(/const periodic=\(\)=>\{[^}]+\}/)?.[0]||'', /refreshServer\(/);
assert.match(catalogCacheScriptR2158, /const originalInvalidateCatalog=window\.invalidateSadairaqCatalog/);
assert.match(catalogCacheScriptR2158, /lastRefreshAt=0;lastRefreshErrorAt=0;lastRefreshError=null;window\.SADA_CATALOG_CACHE_STALE=true/);
assert.match(catalogCacheScriptR2158, /if\(force===true\)\{setBanner\(true\);try\{return await refreshServer\(true\)/);
assert.match(catalogCacheScriptR2158, /catalogVersion:String\(window\.SADA_CATALOG_SERVER_VERSION/);
assert.match(catalogCacheScriptR2158, /serverVersion!==localVersion/);
assert.doesNotMatch(catalogCacheScriptR2158, /if\(localVersion&&serverVersion!==localVersion\)/,'legacy browser caches without a version must refresh once instead of staying stale');
assert.match(server, /if\(p==='\/api\/catalog\/version'&&req\.method==='GET'\)/);
assert.match(server, /firebaseGetJson\('settings\/svcsVersion',8_000\)/);
assert.match(server, /SADA_CATALOG_VERSION_POLL_MS/);
assert.doesNotMatch(html, /DB\.ref\([\"']settings\/svcsVersion[\"']\)\s*;\s*let refreshTimer/,'browsers must not attach Firebase realtime catalog-version listeners');
assert.match(html, /nativeLoad\.call\(window,force===true\)\)\.then\(async rows=>\{window\.SADA_CATALOG_SERVER_VERSION=.*?await saveCurrent\(\)/,'the exact snapshot version must be saved with the IndexedDB cache');

// Legacy category/order metadata readers must not clear confirmed data or independently
// fetch the same catalog during startup. The unified R10 snapshot/cache is the one owner.
const meta32Start=html.indexOf('async function loadMeta32(){');
const order32Start=html.indexOf('async function loadOrder32(){',meta32Start);
const meta32Source=html.slice(meta32Start,order32Start);
assert.match(meta32Source, /sadaHostCatalogSnapshot\('categoryMeta',true\)/);
assert.doesNotMatch(meta32Source, /SECTION_META\s*=\s*\{\s*\}/);
const refresh36Start=html.indexOf('function refresh36(force=false){');
const refresh36End=html.indexOf('window.refreshSadaCatalog36=refresh36;',refresh36Start);
const refresh36Source=html.slice(refresh36Start,refresh36End);
assert.match(refresh36Source, /loader\.call\(window,force===true\)/);
assert.doesNotMatch(refresh36Source, /\/api\/catalog\?path=services|\/api\/catalog\?path=categoryMeta|\/api\/catalog\?path=settings\/catalogOrder/);
assert.match(html, /Startup catalog ownership belongs to the single R10 snapshot \+ IndexedDB cache loader below/);

// Firebase authentication itself has a deadline, and concurrent reads share one OAuth handshake.
assert.match(server, /firebaseAuthContextInFlight=null/);
assert.match(server, /firebaseWithTimeout\(tokenTask,7000,'Google OAuth token'\)/);
assert.match(server, /firebaseWithTimeout\(firebaseAuthContext\(\),timeoutMs,'authorization'\)/);
assert.match(server, /firebaseWithTimeout\(firebaseAuthContext\(\),timeoutMs,'query-authorization'\)/);

// Dashboard preserves the last confirmed real snapshot over process restarts, while marking
// it stale and refreshing in the background. Estimates must never be persisted as confirmed.
assert.match(server, /record=saved\?\.dashboardSnapshot,payload=record\?\.payload/);
assert.match(server, /restoredFromPersistent:true/);
assert.match(server, /function invalidatePersistedAdminDashboardSnapshot\(\)/);
assert.match(server, /dashboardSnapshot:\{savedAt:Date\.now\(\),payload:\{\.\.\.payload,stale:false,restoredFromPersistent:false\}\}/);
assert.match(server, /payload\.source==='server-firebase\+hosting-ledger'&&payload\.usersApproximate===false&&payload\.ordersApproximate===false/);
assert.match(server, /\[ADMIN_DASHBOARD_FIREBASE_READ\]/);

// Shared server cache and release identity.
assert.match(server, /Date\.now\(\)-cached\.at<15000/);
assert.equal(pkg.buildId, buildIdR2158);
assert.equal(configR2158.buildId, buildIdR2158);
assert.equal(fs.readFileSync('BUILD_ID.txt', 'utf8').trim(), buildIdR2158);
assert.ok(server.includes(`const BUILD_ID = '${buildIdR2158}'`));
assert.ok(html.includes(`name="sada-build-id" content="${buildIdR2158}"`));
console.log('PASS: R21.59 version-based catalog invalidation, single server Firebase version watcher, OAuth deadline, persistent confirmed dashboard snapshot, Arabic wallet and release metadata.');


// R21.59: authoritative picker uses exact category membership, clears the prior category,
// preserves the selected Sada offers membership, and paginates large service groups.
const r2159ScriptStart=html.indexOf('<script id="sadairaq-r2159-authoritative-service-picker">');
assert.ok(r2159ScriptStart>=0,'R21.59 authoritative picker script exists');
const r2159ScriptEnd=html.indexOf('</script>',r2159ScriptStart);
assert.ok(r2159ScriptEnd>r2159ScriptStart,'R21.59 picker script is closed');
const r2159Picker=html.slice(r2159ScriptStart,r2159ScriptEnd);
assert.match(r2159Picker,/window\.buildSvcDD=buildSvcDD/);
assert.match(r2159Picker,/window\.SADA_PERFORMANCE_1688\.renderServices\(tempKey\)/);
assert.match(r2159Picker,/target\.dataset\.sadaCategoryRendered='true'/);
assert.match(r2159Picker,/function resolveRowsForPicker\(/);
assert.match(html,/const limit=Math\.min\(rows\.length,view\.page\*PAGE_SIZE\)/,'large selected categories are paginated');
assert.match(html,/alreadyScoped=String\(category\|\|''\)\.startsWith\('__sada54_scoped__r2159__'\)/,'pre-scoped categories remain stable while loading more');
assert.match(server,/catalogVersion:String\(catalogObject\(readJSON\('catalog_settings\.json',\{\}\)\)\.firebaseSvcsVersion/);

const resolverStart=r2159Picker.indexOf(' function resolveRowsForPicker(');
const resolverEnd=r2159Picker.indexOf('\n function currentServices()',resolverStart);
assert.ok(resolverStart>=0&&resolverEnd>resolverStart,'pure resolver source can be tested separately');
const resolverDeps=`
 const norm=value=>String(value??'').toLowerCase().normalize('NFKC').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/[ًٌٍَُِّْـ]/g,'').trim();
 function decodeGlobalCategory(category,prefix){let value=String(category||'').slice(prefix.length);try{value=decodeURIComponent(value)}catch(_){}return value;}
 function uniqueRows(rows){const seen=new Set(),out=[];for(const row of Array.isArray(rows)?rows:[]){if(!row||typeof row!=='object')continue;const provider=String(row.providerId||'').trim(),source=String(row.providerServiceId||row.smmpartyId||row.sourceServiceId||row.serviceId||'').trim(),site=String(row.fbKey||row.key||row.serviceKey||row.siteServiceId||row.internalServiceId||row.id||'').trim();const identity=provider&&source?'provider:'+provider+'|'+source:site?'site:'+site:'fallback:'+norm(row.name||row.serviceName||'')+'|'+String(row.sellingUsd??row.price??'');if(seen.has(identity))continue;seen.add(identity);out.push(row);}return out;}
`;
const resolver=vm.runInNewContext(`(()=>{${resolverDeps}${r2159Picker.slice(resolverStart,resolverEnd)};return resolveRowsForPicker})()`);
const view1={fbKey:'view-1',name:'مشاهدات إنستغرام',app:'instagram'},view2={fbKey:'view-2',name:'مشاهدات إنستغرام',app:'instagram'},follower={fbKey:'follower-1',name:'متابعين إنستغرام',app:'instagram'},tiktok={fbKey:'tik-1',name:'مشاهدات تيك توك',app:'tiktok'},offer={fbKey:'offer-1',name:'خدمة عرض تيركس العراق',app:'instagram',globalCatalogSection:true};
const categoryIndex=new Map([
 ['مشاهدات انستغرام',{name:'مشاهدات إنستغرام',rows:[view1,view2],platforms:new Map([['instagram',[view1,view2]]])}],
 ['متابعين انستغرام',{name:'متابعين إنستغرام',rows:[follower],platforms:new Map([['instagram',[follower]]])}]
]);
categoryIndex.globalEntries=new Map([['عروض راس السنة',{name:'عروض رأس السنة',rows:[offer],platforms:new Map([['sadairaq',[offer]]])}]]);
categoryIndex.globalRows=[offer];
const categoryHelper={globalCategoryPrefix:'__sada_global_category__:',detectPlatform:row=>String(row.app||'other').toLowerCase(),isGlobalOfferRow:row=>row.globalCatalogSection===true};
const allRows=[view1,view2,follower,tiktok,offer];
assert.deepEqual(Array.from(resolver('مشاهدات إنستغرام','instagram',allRows,categoryIndex,categoryHelper)).map(x=>x.fbKey),['view-1','view-2']);
assert.deepEqual(Array.from(resolver('متابعين إنستغرام','instagram',allRows,categoryIndex,categoryHelper)).map(x=>x.fbKey),['follower-1'],'changing from views to followers must not retain prior category rows');
assert.deepEqual(Array.from(resolver('__sada_global_category__:%D8%B9%D8%B1%D9%88%D8%B6%20%D8%B1%D8%A3%D8%B3%20%D8%A7%D9%84%D8%B3%D9%86%D8%A9','sadairaq',allRows,categoryIndex,categoryHelper)).map(x=>x.fbKey),['offer-1'],'global offers category keeps explicitly linked cross-platform services');
assert.deepEqual(Array.from(resolver('__platform__tiktok','tiktok',allRows,categoryIndex,categoryHelper)).map(x=>x.fbKey),['tik-1']);
console.log('PASS: R21.59 exact category switching, Sada global membership, platform isolation, pagination and server version invalidation.');


// R21.60: exercise the exact persistent order-cache implementation embedded in the server.
const orderCacheBlockMatch=server.match(/const ORDER_CACHE_API = \(\(\) => \{[\s\S]*?\n\}\)\(\);/);
assert.ok(orderCacheBlockMatch,'persistent order cache implementation is bundled in server.js');
const orderCachePath=require('node:path');
const orderCacheOs=require('node:os');
const orderCacheCrypto=require('node:crypto');
const orderCacheApi=vm.runInNewContext(orderCacheBlockMatch[0]+'; ORDER_CACHE_API',{fs,path:orderCachePath,crypto:orderCacheCrypto,process:{pid:process.pid}});
const orderCacheRoot=fs.mkdtempSync(orderCachePath.join(orderCacheOs.tmpdir(),'sada-order-cache-'));
try {
 const cache=orderCacheApi.createOrderCache({dataDir:orderCacheRoot,maxOrdersPerUser:100});
 cache.ensure();
 const initial=cache.upsertMany([
  {id:'REQ-1',user:'ali',status:'pending',serviceName:'Instagram views',createdAt:'2026-11-29T08:00:00Z'},
  {id:'REQ-2',user:'ali',status:'processing',serviceName:'Instagram likes',createdAt:'2026-11-29T08:01:00Z'},
  {id:'REQ-1',user:'bob',status:'pending',serviceName:'Different owner',createdAt:'2026-11-29T08:02:00Z'}
 ],{source:'test'});
 assert.equal(initial.users,2);
 assert.equal(cache.readUserSnapshot('ali').orders.length,2);
 assert.equal(cache.readUserSnapshot('bob').orders.length,1);
 const changed=cache.upsert({id:'REQ-1',user:'ali',status:'completed',providerStatus:'Completed',createdAt:'2026-11-29T08:00:00Z'},{source:'status-update'});
 assert.equal(changed.ok,true);
 assert.equal(cache.readUserSnapshot('ali').orders.length,2,'same order update must not duplicate');
 assert.equal(cache.readUserSnapshot('ali').orders.find(x=>x.id==='REQ-1').status,'completed');
 const restarted=orderCacheApi.createOrderCache({dataDir:orderCacheRoot,maxOrdersPerUser:100});
 assert.equal(restarted.readUserSnapshot('ali').orders.length,2,'orders survive creating a new cache instance');
 assert.equal(restarted.readUserSnapshot('ali').orders.find(x=>x.id==='REQ-1').providerStatus,'Completed');
 assert.equal(orderCacheApi.orderOwner({username:'ALi'}),'ALi');
 assert.equal(orderCacheApi.orderIdentity({siteOrderId:'REQ-3'}),'REQ-3');
 const safeFile=fs.readdirSync(restarted.usersDir).find(name=>name.endsWith('.json'));
 assert.match(safeFile,/^[a-f0-9]{64}\.json$/);
 assert.equal(fs.readdirSync(restarted.usersDir).some(name=>name.includes('..')||name.includes('/')),false);
 const migrated=restarted.migrateLegacy([{id:'LEGACY-1',user:'ali',status:'pending'}]);
 assert.equal(migrated.changed,true);
 assert.equal(restarted.readUserSnapshot('ali').orders.length,3);
 assert.match(server,/RECENT_ORDER_CACHE_SYNC_INTERVAL_MS\s*=\s*10_000/);
 assert.match(server,/persistent-order-cache/);
assert.match(server,/function updateExistingOrderLedgerRows\(rows\)/,'status polling updates only records already mirrored in the global ledger');
assert.match(server,/options\.mirrorLedger===true/,'only confirmed order creation may append to the global legacy ledger');
assert.match(server,/userNotificationSaved:true/,'client-created orders confirm the in-app notification path');
assert.match(server,/createUserNotification\(owner,\{type:'order_created'/,'the first confirmed order-save callback creates the customer notification');
 assert.match(server,/if\(p==='\/api\/admin\/order-storage'/);
 assert.match(html,/__SADA1605_ORDER_POLL/);
 assert.match(html,/setInterval\(\(\)=>\{const page=\$\('pg-orders'\)/);
 assert.match(html,/sada-wallet-symbol/);
 console.log('PASS: persistent per-user order archive, hashed isolation, atomic writes, process-restart recovery, legacy migration, prompt order refresh and wallet icon wiring.');
} finally { fs.rmSync(orderCacheRoot,{recursive:true,force:true}); }

// R21.61: bundled platform assets render without network/Firebase waits, empty category
// popovers collapse to measured content, and the current orders loader is kicked on entry.
const r2161Start=html.indexOf('<script id="sadairaq-r2161-instant-category-assets-and-orders">');
assert.ok(r2161Start>=0,'R21.61 final asset/orders script exists');
const r2161End=html.indexOf('</script>',r2161Start);
assert.ok(r2161End>r2161Start,'R21.61 final script is closed');
const r2161=html.slice(r2161Start,r2161End);
const iconObjectText=r2161.match(/const ICONS=(\{[\s\S]*?\});\s*const \$=/)?.[1];
assert.ok(iconObjectText,'R21.61 has a literal embedded platform-image map');
const embeddedIcons=new Function('return ('+iconObjectText+')')();
const bundledManifest=JSON.parse(fs.readFileSync('bundled-assets.json','utf8'));
const embeddedPaths={facebook:'/platform-icons/facebook.svg',instagram:'/platform-icons/instagram.svg',linkedin:'/platform-icons/linkedin.svg',other:'/platform-icons/other.svg',snapchat:'/platform-icons/snapchat.svg',telegram:'/platform-icons/telegram.svg',tiktok:'/platform-icons/tiktok.svg',twitter:'/platform-icons/twitter.svg',whatsapp:'/platform-icons/whatsapp.svg',youtube:'/platform-icons/youtube.svg',sadairaq:'/sadairaq-app-logo.webp'};
for(const key of ['facebook','instagram','linkedin','other','snapchat','telegram','tiktok','twitter','whatsapp','youtube','sadairaq']){
  assert.ok(typeof embeddedIcons[key]==='string'&&embeddedIcons[key].startsWith('data:image/'),'embedded image exists: '+key);
  const base64=embeddedIcons[key].split(',')[1]||'';
  const bytes=Buffer.from(base64,'base64');
  assert.ok(bytes.length>100,'embedded image bytes decode: '+key);
  assert.equal(bytes.toString('base64'),bundledManifest[embeddedPaths[key]].base64,'embedded icon is byte-identical to bundled asset: '+key);
  if(key==='sadairaq')assert.equal(bytes.toString('ascii',0,4),'RIFF','Sada app logo is a bundled WebP');
  else assert.match(bytes.toString('utf8',0,80),/<svg/i,'platform icons are inline SVG: '+key);
}
assert.match(r2161,/img\.loading='eager'/);
assert.match(r2161,/img\.decoding='sync'/);
assert.match(r2161,/decorateCategoryRows\(\)/);
assert.match(r2161,/window\.SADA_R2138_CATALOG_CACHE\?\.read\?\.\(\)/);
assert.match(html,/#cat-menu\.cdd-menu\[data-owner="cat-cdd"\]\{height:var\(--sada-cdd-content-height,auto\)!important/,'empty category dropdown follows measured height rather than a forced tall panel');
assert.match(r2161,/window\.loadOrds\?\.\(false\)/,'orders page calls the final boolean loader signature');
assert.match(r2161,/12500/,'orders loading watchdog is bounded');
assert.match(r2161,/ordersRoot\.classList\.contains\('on'\)/,'orders page class observer triggers the loader on entry');
assert.match(r2161,/pageshow/);
assert.match(r2161,/visibilitychange/);
assert.match(html,/#tb-bal-badge \.sada-wallet-copy\{display:flex!important;flex-direction:row!important/,'wallet label and amount share one horizontal row');
assert.match(server,/function orderLedgerFileSignature\(\)/);
assert.match(server,/ORDER_LEDGER_INDEX_SIGNATURE/);
const cachedOrdersFunction=server.match(/function cachedOrdersForUser\(username\)\{[\s\S]*?\n\}\nasync function syncUserOrdersFromFirebase/);
assert.ok(cachedOrdersFunction,'per-user order reader remains intact');
assert.doesNotMatch(cachedOrdersFunction[0],/readJSON\('orders\.json'/,'each orders-page request does not parse the complete global order file');
const buildId=fs.readFileSync('BUILD_ID.txt','utf8').trim();
assert.ok(buildId.includes('R21.48-PUBLIC-CAPTCHA-SESSION-RESTORE-FIX-AR-'));
assert.equal(pkg.buildId,buildId);
assert.equal(JSON.parse(fs.readFileSync('config.json','utf8')).buildId,buildId);
assert.match(server,new RegExp("const BUILD_ID = '"+buildId.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&')+"'"));
assert.ok(html.includes('name="sada-build-id" content="'+buildId+'"'));
console.log('PASS R21.61: all 11 local platform assets decode, category menu is content-sized, order loader is re-triggered with a bounded fallback, and request path uses a stat-validated per-user order index.');
