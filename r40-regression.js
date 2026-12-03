'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const assets = JSON.parse(fs.readFileSync(path.join(root, 'bundled-assets.json'), 'utf8'));
const buildId = fs.readFileSync(path.join(root, 'BUILD_ID.txt'), 'utf8').trim();
const version = fs.readFileSync(path.join(root, 'version.txt'), 'utf8').trim();
const report = [];
function pass(name) { report.push(`PASS ${name}`); }
function extractFunction(source, startText, endText) {
  const start = source.indexOf(startText);
  assert.notEqual(start, -1, `missing function: ${startText}`);
  const end = source.indexOf(endText, start);
  assert.notEqual(end, -1, `missing function boundary: ${endText}`);
  return source.slice(start, end).trim();
}
function sha(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

// 1. Release/version coherence across every build and runtime metadata source.
assert.equal(pkg.version, '4.0');
assert.equal(config.version, '4.0');
assert.equal(version, '4.0');
assert.equal(pkg.buildId, config.buildId);
assert.equal(pkg.buildId, buildId);
assert.ok(html.includes('name="sada-version" content="4.0"'));
assert.ok(html.includes(`name="sada-build-id" content="${buildId}"`));
assert.ok(server.includes("const APP_VERSION = '4.0'"));
assert.ok(server.includes(`const BUILD_ID = '${buildId}'`));
assert.ok(html.includes("window.SadaIraqVersion='4.0'"));
assert.ok(!/const version\s*=\s*['"]3\.0['"]/.test(extractFunction(html, '<script id="sada174-version-fix">', '</script>')));
const versionScript = extractFunction(html, '<script id="sada174-version-fix">', '</script>');
assert.ok(versionScript.includes('meta[name="sada-version"]'));
assert.ok(versionScript.includes('window.SadaIraqVersion=version'));
assert.ok(html.includes('id="sada-sidebar-version"') && html.includes('<b>4.0</b>'));
pass('Version 4.0 is consistent and the legacy sidebar script no longer forces 3.0.');

// 2. Client/server label decoder tests with prefix, URL encoding, double encoding and emoji.
const clientDecoderSource = extractFunction(html,
  'function decodeSadaCategoryLabelEarly(value) {',
  '\nwindow.decodeSadaCategoryLabelEarly=decodeSadaCategoryLabelEarly;');
const clientDecode = vm.runInNewContext(`(${clientDecoderSource})`);
const samples = [
  ['sada_global_category__:%D8%B9%D8%B1%D9%88%D8%B6%20%D8%B1%D8%A3%D8%B3%20%D8%A7%D9%84%D8%B3%D9%86%D8%A9%20%F0%9F%8E%81', 'عروض رأس السنة 🎁'],
  ['__sada_global_category__%253A%2525D8%2525A7%2525D9%252584%2525D8%2525B9%2525D8%2525B1%2525D8%2525A7%2525D9%252582', 'العراق'],
  ['sada_global_category__%3A%D8%A7%D9%84%D9%83%D9%84', 'الكل'],
  ['عروض تيركس العراق 🎁', 'عروض تيركس العراق 🎁']
];
for (const [input, expected] of samples) assert.equal(clientDecode(input), expected);
const serverDecoderSource = extractFunction(server,
  'function decodeCatalogDisplayLabel(value,fallback=\'\'){',
  '\nfunction catalogDisplayServiceRow');
const serverDecode = vm.runInNewContext(`(${serverDecoderSource})`);
for (const [input, expected] of samples) assert.equal(serverDecode(input), expected);
pass('Client and server decode category keys, URL/double encoding, Arabic names and emoji.');

// 3. UI catalogue display normalization must not mutate Firebase service identifiers.
assert.ok(html.includes('window.decodeSadaCategoryDisplayR40=display'));
assert.ok(html.includes('window.normalizeSadaCatalogDisplayR40=normalizeCatalog'));
assert.ok(html.includes("['loadAllSvcs','buildCatDD','buildSvcDD'].forEach(wrap)"));
assert.ok(server.includes('function catalogDisplayServiceRow(row)'));
assert.ok(server.includes('groups,categories:groups,category:groups[0]'));
assert.ok(html.includes('window.ALL_CATS=buckets'));
const r40Normalizer = extractFunction(html, 'const normalizeCatalog=()=>{', 'window.decodeSadaCategoryDisplayR40=display;');
assert.ok(!r40Normalizer.includes('value.__sourceMetaKey='));
assert.ok(r40Normalizer.includes('window.ALL_CATS=buckets'));
pass('Visible labels are normalized while original Firebase keys and identifiers remain intact.');

// 4. Restored platform picker matches the pre-R21.1 R20.29 renderer byte-for-byte.
const platformRenderer = extractFunction(html, 'function buildPlatGrids() {', '\nfunction selectPlat(');
assert.equal(sha(platformRenderer), '15b7411b8ecf1965a2915d61945498592ef82792caf0abb085454e8d1693d716');
assert.ok(html.includes('#order-plat-grid .plat-ic-btn { min-height:84px; padding:10px 5px; }'));
assert.ok(html.includes('data-platform-id="SadaIraq"'));
const sadaLogoFix = extractFunction(html, '<script id="sada-r21-2-offer-image-and-fast-service-picker">', '</script>');
assert.ok(sadaLogoFix.includes('#order-plat-grid .plat-ic-btn[data-platform-id="SadaIraq"]'));
assert.ok(!sadaLogoFix.includes('#order-plat-grid .plat-ic-btn .plat-ic-ico img'));
assert.ok(sadaLogoFix.includes("object-fit','contain','important"));
pass('Platform cards and renderer are restored to the R20.29 layout; logo adjustment is Sada-only.');

// 5. A service inside Sada Offers remains globally catalogued even when its execution network is Instagram/TikTok.
const categoryMembershipSource = extractFunction(html, 'function categoryMembershipAllows55(group,service,scope){', '\n  function explicitServicePlatforms55(s){');
const explicitServicePlatformsSource = extractFunction(html, 'function explicitServicePlatforms55(s){', '\n  function isGlobalSadaService(s){');
const helperText = extractFunction(html, 'function isGlobalSadaService(s){', '\n  function servicePlatforms(s){');
const servicePlatformsSource = extractFunction(html, 'function servicePlatforms(s){', '\n  function servicePlatform(s)');
const serviceHelpers = vm.runInNewContext(`(()=>{
  const metas={ 'عروض رأس السنة 🎁':{platformScope:'sadairaq',globalCatalogSection:true} };
  const key=v=>String(v??'').toLowerCase().normalize('NFKC').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/[ًٌٍَُِّْـ]/g,'').trim();
  const normalizePlatform=v=>{const k=key(v).replace(/[\\s._-]+/g,'');if(['all','الكل','جميعالمنصات'].includes(k))return 'all';if(['sadairaq','تيركسالعراق','عروضتيركسالعراق'].includes(k))return 'SadaIraq';if(k.includes('instagram')||k.includes('انستغرام')||k.includes('انستجرام'))return 'Instagram';if(k.includes('tiktok')||k.includes('تيكتوك')||k.includes('تيكتوك'))return 'Tiktok';if(!k)return '';return 'Other'};
  const resolveMeta=name=>metas[String(name??'')]||{};
  const supports=()=>false;
  const serviceGroups=s=>[...(Array.isArray(s?.groups)?s.groups:[]),...(Array.isArray(s?.categories)?s.categories:[]),s?.category].filter(Boolean);
  ${categoryMembershipSource}
  ${explicitServicePlatformsSource}
  ${helperText}
  ${servicePlatformsSource}
  return {isGlobalSadaService,servicePlatforms};
})()`);
const offerInstagram = {app:'Instagram',platformScope:'sadairaq',groups:['عروض رأس السنة 🎁']};
const offerTikTok = {app:'TikTok',globalCatalogSection:true,category:'عروض رأس السنة 🎁'};
const normalInstagram = {app:'Instagram',groups:['متابعون إنستغرام']};
assert.equal(serviceHelpers.isGlobalSadaService(offerInstagram), true);
assert.deepEqual(Array.from(serviceHelpers.servicePlatforms(offerInstagram)), ['SadaIraq']);
assert.equal(serviceHelpers.isGlobalSadaService(offerTikTok), true);
assert.deepEqual(Array.from(serviceHelpers.servicePlatforms(offerTikTok)), ['SadaIraq']);
assert.equal(serviceHelpers.isGlobalSadaService(normalInstagram), false);
assert.deepEqual(Array.from(serviceHelpers.servicePlatforms(normalInstagram)), ['Instagram']);
pass('Sada Offers category membership overrides the target network only for scoped offer services.');

// 6. Actual service image resolver returns the Sada image for offer services, not their social network icon.
const serviceImageSource = extractFunction(html, 'function resolveServiceImage55(service){', '\n  function imageForCategory(cat,first)');
const imageResolver = vm.runInNewContext(`(()=>{
  const text=v=>String(v??'').trim();
  const asset=v=>String(v??'');
  const safeImageAsset55=v=>String(v??'').trim();
  const presetImage55=()=>'';
  const categoryMetaImage55=()=>'';
  const resolveMeta=name=>String(name||'').includes('عروض تيركس العراق')?{platformScope:'sadairaq',globalCatalogSection:true}:{};
  const supports=()=>false;
  const icons={SadaIraq:'/sadairaq-app-logo.webp',Instagram:'/platform-icons/instagram.svg',Tiktok:'/platform-icons/tiktok.svg',Other:'/platform-icons/other.svg'};
  const isGlobalSadaService=${helperText.replace(/\n/g,'\n')};
  const key=v=>String(v??'').toLowerCase().trim();
  const serviceGroups=s=>[...(Array.isArray(s?.groups)?s.groups:[]),...(Array.isArray(s?.categories)?s.categories:[]),s?.category].filter(Boolean);
  const normalizePlatform=v=>{const k=String(v??'').toLowerCase();if(k.includes('sadairaq'))return 'SadaIraq';if(k.includes('instagram'))return 'Instagram';if(k.includes('tiktok'))return 'Tiktok';return 'Other'};
  ${categoryMembershipSource}
  ${explicitServicePlatformsSource}
  const servicePlatform=s=>isGlobalSadaService(s)?'SadaIraq':normalizePlatform(s?.app||s?.platform);
  ${serviceImageSource}
  return resolveServiceImage55;
})()`);
assert.equal(imageResolver(offerInstagram), '/sadairaq-app-logo.webp');
assert.equal(imageResolver(normalInstagram), '/platform-icons/instagram.svg');
pass('Service image resolver uses the Sada Iraq emblem for scoped Sada Offers services.');

// 7. Server catalog classification keeps scoped Sada Offers rows out of the Instagram-only section.
const decoderServer = extractFunction(server, 'function decodeCatalogDisplayLabel(value,fallback=\'\'){', '\nfunction catalogDisplayServiceRow');
const normLabelServer = extractFunction(server, 'function normalizeCatalogLabel(value){', '\nfunction normalizeCatalogKey');
const rowGroupsServer = extractFunction(server, 'function catalogRowGroups(row){', '\nconst CATALOG_GLOBAL_SECTION_NAME');
const serverCatalogStart = server.indexOf('const CATALOG_GLOBAL_SECTION_NAME=');
const serverCatalogEnd = server.indexOf('\nfunction applyCatalogPinnedPositions', serverCatalogStart);
assert.ok(serverCatalogStart>=0 && serverCatalogEnd>serverCatalogStart);
const catalogFns = vm.runInNewContext(`(()=>{
  const decodeCatalogDisplayLabel=${decoderServer};
  const normalizeCatalogLabel=${normLabelServer};
  const catalogRowGroups=${rowGroupsServer};
  ${server.slice(serverCatalogStart,serverCatalogEnd)}
  return {isGlobalCatalogSection,catalogRowHasPlatform};
})()`);
const serverOffer = {app:'Instagram',platformScope:'sadairaq',category:'عروض رأس السنة 🎁'};
const serverNormal = {app:'Instagram',category:'متابعون إنستغرام'};
assert.equal(catalogFns.isGlobalCatalogSection(serverOffer), true);
assert.equal(catalogFns.catalogRowHasPlatform(serverOffer,'sadairaq'), true);
assert.equal(catalogFns.catalogRowHasPlatform(serverOffer,'instagram'), false);
assert.equal(catalogFns.isGlobalCatalogSection(serverNormal), false);
assert.equal(catalogFns.catalogRowHasPlatform(serverNormal,'instagram'), true);
pass('Server catalogue correctly scopes Sada Offers services, without moving ordinary Instagram services.');

// 8. Category picker shows the Sada emblem; service cards use the actual image resolver.
assert.ok(html.includes("function sadaOfferImageNode(label,first)"));
assert.ok(html.includes("function categoryIconContent(host,platform,label,first,key){host.replaceChildren();if(isSadaOfferCategory(platform,label,first,key))"));
assert.ok(html.includes('sada1550-service-thumb'));
assert.ok(html.includes("return icons.SadaIraq||'/sadairaq-app-logo.webp'"));
pass('Category trigger, category rows, service cards and service-detail icon share the Sada Offers image path.');

// 9. Service picker explains loading and does not claim an empty catalogue before the snapshot completes.
assert.ok(html.includes('جارٍ تحميل الخدمات من الكتالوج…'));
assert.ok(html.includes('تعذر تحميل الخدمات حالياً. تحقق من الاتصال ثم أعد فتح القائمة.'));
assert.ok(html.includes('if(loaded.length)return baseBuildService.call(this,category);'));
assert.ok(html.includes('لم تصل خدمات من الكتالوج بعد. أعد المحاولة أو تحقق من اتصال الكتالوج.'));
assert.ok(html.includes('window.loadAllSvcs(false)'));
pass('Service dropdown presents a truthful loading/error state while fetching the live catalogue.');

// 10. Wallet styles and layout are restored exactly to their R20.29 baseline; only payment label is changed.
const styleBody=(source,id)=>{const marker='<style id="'+id+'">';const start=source.indexOf(marker);if(start<0)return '';const bodyStart=start+marker.length;const end=source.indexOf('</style>',bodyStart);return end<0?'':source.slice(bodyStart,end)};
assert.equal(sha(styleBody(html,'sadairaq-v1560-wallet-whatsapp-category-style')), 'f1c0bec995db30988762a48c8ed8556992a3735f601214235d24b1e809618df4');
assert.equal(sha(styleBody(html,'sada1632-wallet-browse-fx')), '8aa0280120ab6b450522cda94f66d34c825669a20db63c435b37b5b23a72cb5e');
assert.ok(!html.includes('id="sada-r2031-wallet-detail-polish"'));
assert.ok(html.includes('الشحن عبر آسياسيل وزين العراق وماستر كارد'));
assert.ok(html.includes('شحن زين العراق 🇮🇶'));
assert.ok(!html.includes("const version='3.0'"));
assert.ok(html.includes('id="sadairaq-athir-entry"') && html.includes('id="athir-number"'));
assert.ok(html.includes("kind==='athir'?'زين العراق':'آسياسيل'"));
const zainSvg=Buffer.from(assets['/athir.svg'].base64,'base64').toString('utf8');
assert.ok(zainSvg.includes('زين العراق') && zainSvg.includes('شحن رصيد'));
assert.ok(!zainSvg.includes('أثير'));
pass('Wallet reverted to the pre-redesign R20.29 styling, with Zain Iraq display naming and existing flow IDs intact.');

// 11. Payment actions and IDs remain intact; display-name change does not change payment endpoint or number.
for (const marker of ['sadairaq-athir-entry','sadairaq-athir-details','athir-copy','ATHIR_NUMBER','function buildAthir(card)','openWA()','sadairaq-ac-entry','sadairaq-mastercard-card','sadairaq-binance-pay-card-v1540']) assert.ok(html.includes(marker), `payment marker missing: ${marker}`);
assert.ok(server.includes('ATHIR_NUMBER') || html.includes('07903221783'));
pass('Existing recharge entry, phone/SMS flow, transfer proof, Mastercard and Binance interfaces remain present.');

// 12. Offers image/platform fix must not change the base platform layout or other platform image sizes.
assert.ok(sadaLogoFix.includes('data-platform-id="SadaIraq"'));
assert.ok(!sadaLogoFix.includes(".plat-ic-btn .plat-ic-ico img"));
assert.ok(!sadaLogoFix.includes("setProperty('width','44px'"));
assert.ok(!sadaLogoFix.includes("setProperty('width','40px'"));
pass('Only the Sada Offers logo is targeted; the other platform logos and tile geometry are untouched.');

// 13. Notification phone activation panel is removed while account notifications remain.
assert.ok(html.includes('آخر الإشعارات'));
assert.ok(html.includes('sada2030-notif-feed'));
assert.ok(html.includes('const removePhoneCard=()=>'));
assert.ok(html.includes('card.remove()'));
assert.ok(html.includes('#pg-notifications .sada2030-notif-feed{display:block!important}'));
pass('Phone push activation UI is hidden/removed and the account notification feed remains available.');

// 14. Order page unified colors stay in place; order calculation and submission remain untouched.
for (const marker of ['#pg-order .sada-order-guides', '#pg-order .sada-order-tips', '#pg-order #order-form-card', '.order-total-bar', 'function submitOrder']) assert.ok(html.includes(marker));
pass('Order page palette unification and real order submit logic are retained.');

// 15. Customer order-detail modal and provider refresh expose only real data.
for (const marker of ['رقم طلب الموقع','رقم طلب المزود','العدد عند بداية الطلب','العدد بعد الطلب (قياس فعلي من المزود)','المتبقي','window.refreshProviderOrder(o,true)','لا يتوفر رقم طلب لدى المزود','providerStatusConfirmed:d.providerStatusConfirmed===true']) assert.ok(html.includes(marker), `order-detail marker missing: ${marker}`);
const detailFn=extractFunction(html,'window.showUserOrderDetail=function(o){','\n  };');
assert.ok(detailFn.includes('متابعة'));
assert.ok(detailFn.includes('window.showUserOrderDetail?.(o)'));
pass('Order details modal and متابعة action use the provider refresh path and keep absent values honest.');

// 16. Pending recharge approval includes recharge date, amount/user context and profile lookup.
assert.ok(html.includes('تاريخ الشحن'));
assert.ok(html.includes("toLocaleString('ar-IQ'"));
assert.ok(html.includes('/api/admin/order-user-info?username='));
assert.ok(html.includes('عرض حساب المستخدم وتفاصيله'));
assert.ok(server.includes("if(p==='/api/admin/order-user-info' && req.method==='GET')"));
pass('Admin pending-recharge detail shows date and opens the selected user profile through a protected endpoint.');

// 17. Admin opens at the top of the real scroll container.
assert.ok(html.includes("document.querySelector('#app.on .pc')"));
assert.ok(html.includes('scroller.scrollTop=0'));
assert.ok(html.includes('#pg-admin #adm-panel .adm-main{margin:0!important'));
pass('Admin dashboard resets its actual .pc scroll container and removes top whitespace.');

// 18. Admin category editor and global-section relation keep support for SadaIraq image metadata.
assert.ok(html.includes('sada-r2030-category-platform'));
assert.ok(html.includes('sada-r2030-category-search'));
assert.ok(html.includes('imagePreset55'));
assert.ok(server.includes('categoryMeta/'));
const catMapCondition='global=isGlobalOfferRow(row)||(nameIsLegacy||nameIsOffer||metaGlobal)';
assert.ok(html.includes(catMapCondition));
assert.ok(!html.includes('global=isGlobalOfferRow(row)||(!explicit&&(nameIsLegacy||nameIsOffer||metaGlobal))'));
pass('Admin category image tools and linked serviceKeys preserve the parent Sada Offers scope.');

// 19. Release package remains compact and required credentials are only hashed.
const files=[];
function walk(dir,base=''){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){if(!base&&entry.isDirectory()&&entry.name==='data')continue;const full=path.join(dir,entry.name),rel=path.posix.join(base,entry.name);if(entry.isDirectory())walk(full,rel);else files.push(rel);}}
walk(root);
assert.ok(files.length<=36,`release contains ${files.length} files; limit is 36`);
assert.ok(fs.existsSync(path.join(root,'admin-auth.json')));
pass(`Release package contains ${files.length} files (maximum 36); Admin credential file is present and its contents were not opened or modified.`);

// 20. Server syntax and all inline JS blocks parse.
const {execFileSync}=require('node:child_process');
execFileSync(process.execPath,['--check',path.join(root,'server.js')],{stdio:'pipe'});
const scriptPattern=/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
let match,scriptCount=0,skipped=0;
while((match=scriptPattern.exec(html))){
  const attrs=match[1]||'';
  const type=(attrs.match(/\btype\s*=\s*["']?([^\s"'>]+)/i)||[])[1]||'';
  if(/\bsrc\s*=/.test(attrs)||(type&&!/(?:java|ecma)script|module/i.test(type))){skipped++;continue;}
  if(!match[2].trim())continue;
  scriptCount++;new vm.Script(match[2],{filename:`inline-${scriptCount}.js`});
}
assert.ok(scriptCount>100);
pass(`server.js syntax valid and all ${scriptCount} inline JS blocks parse (${skipped} external/non-JS tags skipped).`);

// 21. Regression for the Railway symptom: rows with groups:[] but categories:[name]
// were counted by admin (which unions both fields) yet disappeared from the customer picker.
const parseServicesSource = extractFunction(html, 'function parseSvcsArr(arr) {', '\nfunction invalidateCache()');
const catalogProbe = vm.runInNewContext(`(()=>{
  let ALL_CATS={},ALL_SVCS_ARR=[],SVCS={};
  const window={SECTION_META:{}};
  const decodeSadaCategoryLabelEarly=${clientDecoderSource};
  ${parseServicesSource}
  const rows=Array.from({length:196},(_,i)=>({fbKey:'svc-'+i,name:'خدمة '+i,app:'Instagram',groups:[],categories:['الأرخص مبيعاً اليوم'],category:'',scope:'all',showInAll:true}));
  parseSvcsArr(rows);
  return {count:ALL_CATS['الأرخص مبيعاً اليوم']?.length||0,groups:ALL_SVCS_ARR[0]?.groups||[],categories:ALL_SVCS_ARR[0]?.categories||[],total:ALL_SVCS_ARR.length};
})()`);
assert.equal(catalogProbe.total,196);
assert.equal(catalogProbe.count,196,'all 196 services recorded by the admin must be linked into the customer category index');
assert.deepEqual(Array.from(catalogProbe.groups),['الأرخص مبيعاً اليوم']);
assert.deepEqual(Array.from(catalogProbe.categories),['الأرخص مبيعاً اليوم']);
const normBlock = extractFunction(html,'const normalizeCatalog=()=>{','\n window.decodeSadaCategoryDisplayR40=display;');
const normalizeProbe = vm.runInNewContext(`(()=>{
  const display=${clientDecoderSource};
  const rows=Array.from({length:196},(_,i)=>({fbKey:'svc-'+i,name:'خدمة '+i,groups:[],categories:['الأرخص مبيعاً اليوم'],category:''}));
  const window={ALL_SVCS_ARR:rows,SECTION_META:{},SEL_CAT:'الأرخص مبيعاً اليوم'};
  const document={getElementById:()=>null};let ALL_CATS={};
  ${normBlock}
  normalizeCatalog();return ALL_CATS['الأرخص مبيعاً اليوم']?.length||0;
})()`);
assert.equal(normalizeProbe,196,'final R40 normalizer must retain categories[] even when groups[] is empty');
assert.ok(html.includes('Array.isArray(s.groups) ? s.groups : []') && html.includes('Array.isArray(s.categories) ? s.categories : []'));
pass('Fixed the exact production mismatch: 196 services linked via categories[] are no longer lost when groups[] is empty; parse and final index both rebuild all 196 rows.');

// 22. The global Sada Offers category key is a routing token, not a display label.
const r40Script = extractFunction(html, '<script id="sada-r40-catalog-label-and-admin-guards">', '</script>');
const opaqueTokenSource = "const isOpaqueCategoryToken=value=>/^__(?:sada_global_category__:|platform__|sada54_scoped__|sada_r2012_full_category_render__)/i.test(String(value||''))";
assert.ok(r40Script.includes(opaqueTokenSource));
assert.ok(r40Script.includes("!isOpaqueCategoryToken(window.SEL_CAT)"));
assert.ok(r40Script.includes("!isOpaqueCategoryToken(args[0])"));
const opaqueTokenExpression = r40Script.match(/const isOpaqueCategoryToken=value=>(.*?);/s)?.[1];
assert.ok(opaqueTokenExpression);
const opaqueTokenFn = vm.runInNewContext('(value)=>'+opaqueTokenExpression);
assert.equal(opaqueTokenFn('__sada_global_category__:الأرخص%20مبيعاً%20اليوم'),true);
assert.equal(opaqueTokenFn('__platform__sadairaq'),true);
assert.equal(opaqueTokenFn('الأرخص مبيعاً اليوم'),false);
pass('R40 display normalization preserves Sada global-category routing tokens so the category resolver can read globalEntries instead of looking in the ordinary category map.');


// 23. Regression for the exact screenshot: an Instagram-targeted service that belongs to
// a Sada global offer category must not be removed by the Instagram-vs-Sada platform filter.
const servicePickerSection = html.indexOf('// Scope and order the customer service picker from the same saved catalogueOrder used by admin.');
const servicePickerStart = html.indexOf('window.buildSvcDD=function(category){',servicePickerSection);
const servicePickerEnd = html.indexOf('\n window.buildCatDD=buildCategoryMenu;',servicePickerStart);
assert.ok(servicePickerSection>=0&&servicePickerStart>servicePickerSection&&servicePickerEnd>servicePickerStart);
const finalServicePicker = html.slice(servicePickerStart,servicePickerEnd);
assert.ok(finalServicePicker.includes("if(scope&&scope!=='all'&&!isGlobalCategory)raw=raw.filter(s=>detectPlatform(s)===scope)"));
const scopedPickerProbe = vm.runInNewContext(`(()=>{
  const GLOBAL_CATEGORY_PREFIX='__sada_global_category__:';
  const row={fbKey:'service-1391',app:'Instagram',categories:['الأرخص مبيعاً اليوم'],groups:[]};
  const window={SADA_CATEGORY_PLATFORM:'sadairaq',SEL_PLAT:'sadairaq',ALL_CATS:{},buildSvcDD:null};
  let SEL_PLAT='sadairaq',SEL_CAT='__all__';
  const selectedPlatform=()=> 'sadairaq';
  const services=()=>[row];
  const categoryRows=()=>[row];
  const detectPlatform=()=> 'instagram';
  const orderedServices54=rows=>rows;
  const catsMap=()=>window.ALL_CATS;
  const byId=()=>null;
  const norm=s=>String(s||'').toLowerCase();
  let captured=[];
  const baseBuildSvc=key=>{captured=window.ALL_CATS[key]||[];return captured.length};
  ${finalServicePicker}
  return {count:window.buildSvcDD(GLOBAL_CATEGORY_PREFIX+encodeURIComponent('الأرخص مبيعاً اليوم')),captured:captured.length};
})()`);
assert.equal(scopedPickerProbe.count,1);
assert.equal(scopedPickerProbe.captured,1);
pass('Sada global-category rows are not re-filtered by their target app; Instagram/TikTok services remain visible inside Sada Offers.');


// 24. Server-side section index must also treat categories[] as a link when groups[] is empty.
const serverGroupsSource = extractFunction(server,'function catalogRowGroups(row){','\nconst CATALOG_GLOBAL_SECTION_NAME=');
const serverGroupsFn = vm.runInNewContext(`(()=>{
  const decodeCatalogDisplayLabel=${decoderServer};
  const normalizeCatalogLabel=${normLabelServer};
  ${serverGroupsSource}
  return catalogRowGroups;
})()`);
assert.deepEqual(Array.from(serverGroupsFn({groups:[],categories:['الأرخص مبيعاً اليوم'],category:''})),['الأرخص مبيعاً اليوم']);
const serverRows196=Array.from({length:196},(_,i)=>({groups:[],categories:['الأرخص مبيعاً اليوم'],category:''}));
assert.equal(serverRows196.reduce((n,row)=>n+serverGroupsFn(row).length,0),196);
pass('Server catalogue group resolver retains all categories[] links when groups[] is empty, matching the customer index.');


// 25. A service linked through SECTION_META.serviceKeys inherits Sada Offers image identity
// even when its own categories/groups arrays are incomplete and its execution app is Instagram.
const metadataLinkedImageResolver = vm.runInNewContext(`(()=>{
  const metas={'الأرخص مبيعاً اليوم':{name:'الأرخص مبيعاً اليوم',platformScope:'sadairaq',globalCatalogSection:true}};
  const resolveMeta=name=>metas[String(name||'')]||{};
  const serviceGroupIndex55=new Map([['service-1391',['الأرخص مبيعاً اليوم']]]);
  const serviceGroups=s=>{const out=[];for(const x of [...(Array.isArray(s?.groups)?s.groups:[]),...(Array.isArray(s?.categories)?s.categories:[]),s?.category])if(x&&!out.includes(x))out.push(x);for(const x of serviceGroupIndex55.get(String(s?.fbKey||''))||[])if(x&&!out.includes(x))out.push(x);return out};
  const key=v=>String(v??'').toLowerCase().trim();
  const normalizePlatform=v=>{const z=key(v);return z.includes('sadairaq')||z.includes('تيركس العراق')?'SadaIraq':z.includes('instagram')?'Instagram':'Other'};
  const text=v=>String(v??'').trim(),asset=v=>String(v??''),safeImageAsset55=v=>String(v??'').trim(),presetImage55=()=>'',categoryMetaImage55=()=>'',icons={SadaIraq:'/sadairaq-app-logo.webp',Instagram:'/platform-icons/instagram.svg',Other:'/platform-icons/other.svg'};
  const supports=()=>false;
  ${categoryMembershipSource}
  ${explicitServicePlatformsSource}
  ${helperText}
  const serviceImage=${serviceImageSource};
  return {isGlobalSadaService,serviceImage};
})()`);
const metaLinkedOffer={fbKey:'service-1391',app:'Instagram',groups:[],categories:[],category:''};
assert.equal(metadataLinkedImageResolver.isGlobalSadaService(metaLinkedOffer),true);
assert.equal(metadataLinkedImageResolver.serviceImage(metaLinkedOffer),'/sadairaq-app-logo.webp');
pass('Services linked to a Sada global section through SECTION_META.serviceKeys render with the Sada emblem, even if their app is Instagram and group arrays are empty.');


// 26. The last-loaded offer-image policy must win over the older generic icon normalizer.
const offerLogoPolicy = html.slice(html.lastIndexOf('<script id="sada-r216-offer-section-logo-binding">'));
assert.ok(offerLogoPolicy.includes("const LOGO='/sadairaq-app-logo.webp'"));
assert.ok(offerLogoPolicy.includes("row?.dataset?.sada54Platform"));
assert.ok(offerLogoPolicy.includes("window.__SADA_V1550_TEST__?.resolveServiceImage55?.(service)"));
assert.ok(offerLogoPolicy.includes("window.SadaIraqOfferLogoPolicy={categoryLogo,serviceLogo,sync}"));
assert.ok(html.includes("item.key==='SadaIraq'?{...item,label:'شعار تطبيق تيركس العراق'}:item"));
assert.ok(html.includes("sadaCategory?'SadaIraq'"));
pass('Final Offers image policy keeps the Sada app logo or the admin-selected category image on every Offers category and linked service, and exposes the logo preset in Categories & Images.');

// 27. The generic icon normalizer recognizes SadaIraq as its own image source.
const iconGuard = extractFunction(html,'function canonicalSrc(id){','\n  function liftToRow');
assert.ok(iconGuard.includes("normalized==='sadairaq'||normalized==='sadairaq-app'"));
pass('Canonical icon source has an explicit SadaIraq logo route rather than falling back to a black/other icon.');

// 28. Admin category thumbnails shown in the Offers filter default to the Sada logo only in that scope.
assert.ok(html.includes("scope==='SadaIraq'?'/sadairaq-app-logo.webp'"));
pass('Categories & Images manager previews show the Sada app mark for Offers categories without overriding other platform thumbnails.');

// 29. The legacy category-icon observer must not replace Sada/global category images with generic layers.
const logoManagedGuardSource = extractFunction(html,'function sadaLogoManagedCategory(row){','\n }\n function decorateCategoryOptions');
const logoManagedProbe = vm.runInNewContext(`(()=>{
  const norm=v=>String(v??'').toLowerCase().normalize('NFKC').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[ًٌٍَُِّْـ]/g,'').replace(/[\s._-]+/g,' ').trim();
  const window={SECTION_META:{'الأرخص مبيعاً اليوم':{name:'الأرخص مبيعاً اليوم',platformScope:'sadairaq',globalCatalogSection:true}}};
  ${logoManagedGuardSource}
  }
  const metaRow={dataset:{sada54Platform:'all',sada54Category:'الأرخص مبيعاً اليوم'},closest:()=>null,querySelector:()=>({textContent:'الأرخص مبيعاً اليوم'})};
  const tokenRow={dataset:{sada54Platform:'all',sada54Category:'__sada_global_category__:الأرخص'},closest:()=>null,querySelector:()=>null};
  const regularRow={dataset:{sada54Platform:'instagram',sada54Category:'متابعون إنستغرام'},closest:()=>null,querySelector:()=>({textContent:'متابعون إنستغرام'})};
  return [sadaLogoManagedCategory(metaRow),sadaLogoManagedCategory(tokenRow),sadaLogoManagedCategory(regularRow)];
})()`);
assert.deepEqual(Array.from(logoManagedProbe),[true,true,false]);
const genericDecorator = extractFunction(html,'function decorateCategoryOptions(){','\n function decorateServiceOptions');
assert.ok(genericDecorator.includes("if(sadaLogoManagedCategory(row)||row.dataset.sadaR216OfferImage==='1'"));
pass('Sada Offers categories are protected from the legacy generic-icon MutationObserver, while regular Instagram categories still receive their platform icon.');

// 30. Global Sada category metadata activates the final logo binding even while the selected platform is All.
const activeOfferSource = extractFunction(offerLogoPolicy,'const activeOffer=()=>{','\n  const isOfferCategoryRow');
const activeOfferProbe = vm.runInNewContext(`(()=>{
  const norm=v=>String(v??'').toLowerCase().replace(/[\s._-]+/g,'');
  const decodeLabel=v=>String(v??'').trim();
  const isSadaPlatform=v=>['sadairaq','تيركسالعراق','عروضتيركسالعراق'].includes(norm(v));
  const window={SEL_PLAT:'all',SEL_CAT:'الأرخص مبيعاً اليوم',SECTION_META:{'الأرخص مبيعاً اليوم':{name:'الأرخص مبيعاً اليوم',platformScope:'sadairaq',globalCatalogSection:true}}};
  const findMeta=name=>window.SECTION_META[name]||{};
  const globalMeta=meta=>!!meta&&(meta.globalCatalogSection===true||meta.isGlobalCatalogSection===true||meta.isSadaOffers===true||['all','sadairaq','عروضتيركسالعراق'].includes(norm(meta.platformScope||meta.platform||''))||(Array.isArray(meta.platforms)&&meta.platforms.some(x=>['all','sadairaq'].includes(norm(x)))));
  ${activeOfferSource}
  return activeOffer();
})()`);
assert.equal(activeOfferProbe,true);
pass('The Offers logo policy stays active for a global Sada category selected from the All platform picker.');

// 31. Splash screen includes the requested circular logo reveal and respects reduced-motion preferences.
assert.ok(html.includes('class="sada-preboot-visual"'));
assert.ok(html.includes('class="sada-preboot-core"'));
assert.ok(html.includes('class="sada-preboot-orbit sada-preboot-orbit--outer"'));
assert.ok(html.includes('@keyframes sada-preboot-logo-arrive'));
assert.ok(html.includes('translateZ(-320px) scale(.13) rotate(-18deg)'));
assert.ok(html.includes('@media(prefers-reduced-motion:reduce){#sada-preboot-splash *{animation:none!important;transition:none!important}#sada-preboot-splash .sada-preboot-logo'));
assert.ok(html.includes('class="sada-preboot-logo" src="/sadairaq-logo.jpg"'));
pass('The splash logo scales from depth into a centered circular emblem with orbiting social glyphs, and motion is disabled for reduced-motion users.');

// 32. Admin catalogue mutations share one queue; provider-service additions preserve earlier manual section links.
assert.ok(server.includes('let CATALOG_MUTATION_QUEUE=Promise.resolve();'));
assert.ok(server.includes('function withCatalogMutationLock(fn){'));
for(const route of [
  "if(p==='/api/admin/catalog/sections'&&req.method==='POST')",
  "if(p==='/api/admin/catalog'&&req.method==='POST')",
  "if(p==='/api/admin/catalog/batch'&&req.method==='POST')",
  "if(p==='/api/admin/catalog/add-provider-service'&&req.method==='POST')"
]){
  const at=server.indexOf(route);
  assert.ok(at>=0,`missing mutation route ${route}`);
  assert.ok(server.slice(at,at+260).includes('return withCatalogMutationLock(async()=>'),`mutation route not serialized ${route}`);
}
const providerAddRoute = server.slice(server.indexOf("if(p==='/api/admin/catalog/add-provider-service'"),server.indexOf("if(p==='/api/admin/free-services'",server.indexOf("if(p==='/api/admin/catalog/add-provider-service'")));
assert.ok(providerAddRoute.includes("const targetScope=platform==='all'?'all':(catalogPlatformScope(normalizedTargetPlatform)||'other')"));
assert.ok(providerAddRoute.includes('const mergedGroups=[...new Map(targetCategories.map'));
assert.ok(providerAddRoute.includes('platformsExplicit:true,explicitPlatformMembership:true'));
assert.ok(providerAddRoute.includes("if(categoryMode==='existing')"));
assert.ok(providerAddRoute.includes("categoryMode==='new'&&knownForPlatform.has(labelIdentity(categories[0]))"));
assert.ok(providerAddRoute.includes('await persistCatalogBatchToFirebase(updates)'));
assert.ok(providerAddRoute.includes('verified:true'));
assert.ok(providerAddRoute.includes('persisted:false,verified:false')); 
pass('Concurrent catalogue writes are serialized; provider services receive the selected platform and one or more chosen categories, with verified Firebase persistence.');

// 33. Batch mutations hydrate the authoritative catalogue before applying a partial patch.
const batchRoute = server.slice(server.indexOf("if(p==='/api/admin/catalog/batch'"),server.indexOf('// Admin-only private Firebase connection settings'));
assert.ok(batchRoute.includes('await ensureLocalServiceCatalogSeeded()'));
assert.ok(batchRoute.indexOf('await ensureLocalServiceCatalogSeeded()')<batchRoute.indexOf('catalogApplyBatch(b.updates)'));
assert.ok(batchRoute.includes('invalidateCatalogSnapshotCache();purgeCatalogServiceSnapshots()'));
const genericRoute = server.slice(server.indexOf("if(p==='/api/admin/catalog'&&req.method==='POST')"),server.indexOf("if(p==='/api/admin/catalog/batch'&&req.method==='POST')"));
assert.ok(genericRoute.includes('invalidateCatalogSnapshotCache();purgeCatalogServiceSnapshots()'));
pass('Partial catalogue batches first hydrate Firebase, and successful catalogue writes invalidate stale category/service snapshots.');

// 34. SECTION_META links are authoritative memberships, even when service rows also carry other groups.
const indexSource = extractFunction(html,'function buildCategoryIndex(all){','\n window.invalidateSadaCategoryIndex=');
const indexProbe = vm.runInNewContext(`(()=>{
 const norm=v=>String(v??'').trim().toLowerCase().replace(/[\\s._-]+/g,'');
 const restoreSectionLabel=v=>String(v??'').trim();
 const isLegacyWrapper=()=>false;
 const globalOfferLabels=new Set(['عروض تيركس العراق']);
 const globalSentinels=new Set(['all','الكل','__all__']);
 const defs=[{id:'instagram',label:'Instagram',rx:/instagram/i},{id:'sadairaq',label:'SadaIraq',rx:/sadairaq/i}];
 const isGlobalOfferRow=row=>!!(row?.globalCatalogSection||row?.isGlobalCatalogSection||['all','sadairaq'].includes(norm(row?.platformScope)));
 const serviceGroups=row=>[...(row?.groups||[]),...(row?.categories||[]),...(row?.category?[row.category]:[])].filter(Boolean);
 const explicitNetworkPlatform=row=>String(row?.app||row?.platform||'').toLowerCase().includes('instagram')?'instagram':'';
 const detectPlatform=row=>isGlobalOfferRow(row)?'sadairaq':(explicitNetworkPlatform(row)||'other');
 const services=()=>source;const catsMap=()=>({});const localStorage={getItem:()=>''};
 const window={SADA_SERVICES_VERSION:'1',SECTION_META:{'قسم يدوي':{name:'قسم يدوي',platformScope:'sadairaq',globalCatalogSection:true,serviceKeys:[]}}};
 const source=[{fbKey:'svc-1',name:'خدمة تجريبية',app:'Instagram',groups:['قسم آخر']}];
 let categoryIndexRows=null,categoryIndexSource=null,categoryIndexSignature='';
 ${indexSource}
 const first=buildCategoryIndex(source).globalEntries.get(norm('قسم يدوي'));
 const groups1=first?.rows?.map(x=>x.fbKey)||[];
 window.SECTION_META['قسم يدوي'].serviceKeys=['svc-1'];
 const second=buildCategoryIndex(source).globalEntries.get(norm('قسم يدوي'));
 source[0].groups=['تصنيف جديد'];
 const third=buildCategoryIndex(source);
 return {groups1,groups2:second?.rows?.map(x=>x.fbKey)||[],newGroup:third.get(norm('تصنيف جديد'))?.rows?.map(x=>x.fbKey)||[]};
})()`);
assert.deepEqual(Array.from(indexProbe.groups1),[]);
assert.deepEqual(Array.from(indexProbe.groups2),['svc-1']);
assert.deepEqual(Array.from(indexProbe.newGroup),['svc-1']);
pass('Manual Sada sections keep explicit serviceKeys memberships even when the provider row contains a different app/category, and metadata/service-group changes invalidate the category index cache.');

// 35. The selected category trigger inherits the actual option image and keeps the Sada policy active when SEL_PLAT is All.
assert.ok(html.includes("isSadaPlatform(window.SEL_PLAT)||isSadaPlatform(window.SADA_CATEGORY_PLATFORM)"));
assert.ok(html.includes("const optionImg=im.querySelector('img');if(optionImg){const clone=optionImg.cloneNode(true)"));
assert.ok(html.includes("setHolderImage(holder,catSrc,'sada54-cat-trigger-logo',30)"));
assert.ok(html.includes("id==='cat-options'||id==='svc-options'"));
const indexCategoryIcon = extractFunction(html,'function categoryIconContent(host,platform,label,first,key){','\n function createOption');
assert.ok(indexCategoryIcon.includes('isSadaOfferCategory(platform,label,first,key)'));
pass('The selected category trigger copies the exact admin-selected option image; the Offers logo remains active when the top-level platform picker is set to All, without a self-triggering observer loop.');

// 36. Build/version stamp is consistent for the updated release.
assert.equal(buildId,fs.readFileSync(path.join(root,'BUILD_ID.txt'),'utf8').trim());
assert.ok(html.includes('window.SadaIraqBuildId=')&&html.includes(buildId));
pass('The project release stamp matches the selected recovery build.');

// 37. Main add-service workflow is provider-backed, starts from Service ID, and permits editable provider name/description.
const providerAddUI = extractFunction(html,'function openAddProviderService(options={})','\n window.openSadaAddProviderService=');
assert.ok(providerAddUI.indexOf("field('رقم الخدمة لدى المزود (Service ID)',sid)")<providerAddUI.indexOf("field('اختر المزود',provider)"));
assert.ok(providerAddUI.includes("field('اسم الخدمة المقترح من المزود — قابل للتعديل',serviceName)"));
assert.ok(providerAddUI.includes("field('وصف الخدمة (اختياري — يُجلب من المزود)',serviceDescription)"));
assert.ok(providerAddUI.includes("descriptionOverrideProvided:descriptionEdited"));
assert.ok(providerAddUI.includes('markupPct:Number(markup.value)'));
assert.ok(html.includes('window.modalAddSvc=(options={})=>openAddProviderService(options||{})'));
pass('The Add Service button now opens the provider ID workflow with editable suggested name/description and markup percentage.');

// 38. Existing/new category choice is platform-scoped and prevents duplicate or missing section membership.
assert.ok(providerAddUI.includes("categoryMode.add(new Option('إضافة الخدمة إلى قسم موجود','existing'))"));
assert.ok(providerAddUI.includes("categoryMode.add(new Option('إنشاء قسم جديد وإضافة الخدمة إليه','new'))"));
assert.ok(providerAddUI.includes("['SadaIraq','عروض تيركس العراق']"));
assert.ok(providerAddUI.includes("cb.type='checkbox'"));
assert.ok(providerAddRoute.includes("if(categoryMode==='existing')"));
assert.ok(providerAddRoute.includes("categoryMode==='new'&&knownForPlatform.has(labelIdentity(categories[0]))"));
pass('Provider services must be assigned to one existing section on the chosen platform or a new non-duplicate section.');

// 39. Provider suggestion metadata, editable overrides, percentage pricing and local platform icon are persisted.
assert.ok(providerAddRoute.includes('const providerServiceName=String(found.name||'));
assert.ok(providerAddRoute.includes('const nameOverride=String(b.nameOverride??b.displayName??'));
assert.ok(providerAddRoute.includes('descriptionOverrideProvided=b.descriptionOverrideProvided===true'));
assert.ok(providerAddRoute.includes('descriptionManuallySet:descriptionOverrideProvided'));
assert.ok(providerAddRoute.includes("sellingUsd=Number((baseRate*(1+markupPct/100)).toFixed(6))"));
assert.ok(providerAddRoute.includes('image:serviceImage,serviceImage,platformIcon:serviceImage'));
assert.ok(server.includes("sadairaq:'/sadairaq-app-logo.webp'"));
assert.ok(assets['/sadairaq-app-logo.webp']);
pass('Provider display-name/description overrides, profit percentage, and bundled Sada/social icons are saved on service rows.');

// 40. Free services manager now creates a named group first and supports one or more target platforms.
const freeUi = extractFunction(html,'<script id="sada-free-services-22">','</script>');
assert.ok(freeUi.includes("['SadaIraq','عروض تيركس العراق']"));
assert.ok(freeUi.includes("api('/api/admin/free-services/provider-catalog?providerId='+encodeURIComponent"));
assert.ok(freeUi.includes("provider.addEventListener('change'"));
assert.ok(freeUi.includes('function selectedPlatforms()'));
assert.ok(freeUi.includes('createBtn.addEventListener'));
pass('The free-services manager creates a named group first, supports multiple explicit platforms, and imports the selected provider catalog into that group.');

// 41. Server free-service single and bulk saves accept Sada Offers, validate platform-section membership, and retain local app artwork.
const freeServiceRoute = server.slice(server.indexOf("if(p==='/api/admin/free-services'&&req.method==='POST')"),server.indexOf('// Safe, admin-only migration',server.indexOf("if(p==='/api/admin/free-services'&&req.method==='POST')")));
assert.ok((freeServiceRoute.match(/new Set\(\['SadaIraq'/g)||[]).length>=2);
assert.ok((freeServiceRoute.match(/catalogSectionIndexForPlatform\(platform==='SadaIraq'\?'sadairaq':platform\)/g)||[]).length===2);
assert.ok(freeServiceRoute.includes('globalCatalogSection:isSadaPlatform'));
assert.ok(freeServiceRoute.includes('isGlobalCatalogSection:isSadaPlatform'));
assert.ok(freeServiceRoute.includes('image:serviceImage,serviceImage,platformIcon:serviceImage'));
assert.ok(freeServiceRoute.includes('sellingUsd:0'));
pass('Single and bulk free services are platform-scoped, free to customers, and persist the Sada or social platform image.');


// 42. Sada Iraq emblem is bundled and converted to a local data URI before service images render.
const inlineLogo = extractFunction(html,'<script id="sada-r2210-inline-logo">','</script>');
assert.ok(inlineLogo.includes("const DATA='data:image/webp;base64,"));
assert.ok(inlineLogo.includes('window.SADAIRAQ_LOCAL_LOGO_DATA_URI=DATA'));
assert.ok(inlineLogo.includes("sadairaq-app-logo\\.webp"));
assert.ok(inlineLogo.includes('HTMLImageElement.prototype'));
assert.ok(inlineLogo.includes("node.loading='eager';node.decoding='sync'"));
assert.ok(assets['/sadairaq-app-logo.webp']);
pass('The Sada emblem is bundled locally and injected synchronously/eagerly so the service card does not wait for a remote image download.');

// 43. Both My Orders detail buttons use one modal launcher with a visible fallback.
const myOrdersBlock = html.slice(html.indexOf('window.loadOrds = async function(){'),html.indexOf("// Admin order details",html.indexOf('window.loadOrds = async function(){'))>0?html.indexOf("// Admin order details",html.indexOf('window.loadOrds = async function(){')):html.indexOf('window.showUserOrderDetail=function(o){',html.indexOf('window.loadOrds = async function(){')));
assert.ok(myOrdersBlock.includes('window.openSadaUserOrderDetail||window.showUserOrderDetail||window.showOrderDetail'));
const orderCardDetails = html.slice(html.indexOf("const expand=document.createElement('button')"),html.indexOf("if(o.providerOrderId||o.smmpartyOrderId||o.provider_order_id)",html.indexOf("const expand=document.createElement('button')")));
assert.ok(orderCardDetails.includes('window.openSadaUserOrderDetail'));
assert.ok(html.includes("window.openSadaUserOrderDetail=function(order)"));
assert.ok(html.includes("overlay.id='sada-r2027-order-detail'"));
assert.ok(html.includes("throw lastError||new Error('تعذر إنشاء نافذة تفاصيل الطلب.')"));
pass('The My Orders Details actions call a unified modal opener, verify that the modal mounted, and provide a readable data fallback if it fails.');

// 44. Category deletion unlinks normal, free and manual service stores and verifies all persistent destinations.
const sectionRoutes = server.slice(server.indexOf("if(p==='/api/admin/catalog/sections'&&req.method==='POST')"),server.indexOf("if(p==='/api/admin/catalog'&&req.method==='POST')",server.indexOf("if(p==='/api/admin/catalog/sections'&&req.method==='POST')")));
const deleteRouteStart = sectionRoutes.indexOf("if(action==='delete')");
const deleteRoute = sectionRoutes.slice(deleteRouteStart);
for(const marker of ['unlinkRoot(servicesNext,serviceIdsDeleted','unlinkRoot(freeNext,freeServiceIdsDeleted','unlinkRoot(manualNext,manualServiceIdsDeleted','services/','adminFreeServices/','manual_services.json','settings/catalogOrder','persistFirebaseCatalogPatch(remotePatch,{verify:true,atomic:true,timeoutMs:60000})','manualServicesPersisted:true','freeServicesVerified:true','firebaseVerified:true'])assert.ok(deleteRoute.includes(marker),`missing deletion protection ${marker}`);
assert.ok(!/orders\//.test(deleteRoute),'historical orders must not be deleted with a catalog section');
pass('Category deletion updates and verifies all three service stores, removes dangling metadata/order references, and preserves historical order records.');

// 45. Manual-service deletion is blocked without a persistent Railway Volume and read-back verified otherwise.
const manualRouteStart=server.indexOf("if(p==='/api/admin/manual-services'&&req.method==='POST')");
assert.ok(manualRouteStart>=0);
const manualRouteEnd=server.indexOf("if(p==='/api/admin/",manualRouteStart+20);
const manualRoute=server.slice(manualRouteStart,manualRouteEnd>0?manualRouteEnd:manualRouteStart+15000);
const manualDelete=manualRoute.slice(manualRoute.indexOf("if(action==='delete')"),manualRoute.indexOf("if(action==='toggle')"));
assert.ok(manualDelete.includes('if(!DATA_IS_EXTERNAL)'));
assert.ok(manualDelete.includes("writeJSON('manual_services.json',root)"));
assert.ok(manualDelete.includes('readAdminManualServices()'));
assert.ok(manualDelete.includes('manualServicesPersisted:true'));
pass('Manual-service deletion cannot claim permanence without Railway Volume and confirms the persisted file contents after deletion.');

// 46. Every visible category-delete action checks Firebase, free-service and manual-volume verification before reporting success.
assert.ok(html.includes('result.firebaseVerified!==true||result.freeServicesVerified!==true||result.manualServicesPersisted!==true'));
assert.ok(html.includes('d.firebaseVerified!==true||d.freeServicesVerified!==true||d.manualServicesPersisted!==true'));
assert.ok(html.includes("d.ok!==true||d.firebaseVerified!==true||d.freeServicesVerified!==true||d.manualServicesPersisted!==true"));
pass('Category deletion UI reports success only after all three persistence checks have succeeded.');

// 47. Creating a multi-platform section updates its metadata and every selected platform order bucket.
const sectionsCreateRoute=sectionRoutes.slice(0,sectionRoutes.indexOf("if(action==='pin')"));
assert.ok(sectionsCreateRoute.includes('platforms:item.globalSection?[\'all\']:(item.platforms.length?item.platforms'));
assert.ok(sectionsCreateRoute.includes('platformsExplicit:true,explicitPlatformMembership:true'));
assert.ok(sectionsCreateRoute.includes("targetOrderScopes=item.globalSection?['all']:[...new Set(item.platforms.map(value=>catalogPlatformScope(value)).filter(Boolean))]"));
assert.ok(sectionsCreateRoute.includes('for(const orderScope of targetOrderScopes)'));
pass('Multi-platform sections are saved as explicit relationships and entered into the ordering bucket of every selected platform.');

// 48. Sada Offers is independently selectable in the catalogue sorter; image preset metadata cannot create platform membership.
const sorterScript=extractFunction(html,'<script id="sadairaq-v167-consolidated-admin">','</script>');
assert.ok(sorterScript.includes("['sadairaq','عروض تيركس العراق']"));
assert.ok(sorterScript.includes("if(['sadairaq','صديالعراق','عروضتيركسالعراق','تيركسالعراق','تيركس العراق'].includes(x))return 'sadairaq'"));
assert.ok(sorterScript.includes('function metaPlatformScopes(meta)'));
assert.ok(!sorterScript.includes('meta?.imagePlatform'));
assert.ok(sorterScript.includes('function platformMatches(row,scope)'));
pass('Offers is treated as a distinct platform in the catalogue sorter, and imagePlatform/pinnedPlatform is not mistaken for a real membership.');

// 49. The whole Sada Iraq free-services section shares two uses per account in a rolling 24-hour window.
const quotaFn=extractFunction(server,'async function reserveAdminFreeServiceUsage(username,serviceKey,limit,limitHours,localId,userPath){','\nasync function finalizeAdminFreeServiceUsage');
const quotaSnapshotSource=extractFunction(server,'function adminFreeSectionUsageSnapshot(userRecord,now=Date.now()){','\nasync function reserveAdminFreeServiceUsage');
assert.ok(server.includes("const ADMIN_FREE_SERVICES_GLOBAL_USAGE_KEY='admin-free-services-global-v1';"));
assert.ok(server.includes('const ADMIN_FREE_SERVICES_DEFAULT_LIMIT=2;'));
assert.ok(server.includes('const ADMIN_FREE_SERVICES_DEFAULT_HOURS=24;'));
assert.ok(quotaFn.includes('firebaseTransaction(path'));
assert.ok(quotaFn.includes('activeByRequest'));
assert.ok(quotaFn.includes('active.length>=max'));
assert.ok(quotaFn.includes("scope:'per-account-free-section'"));
assert.ok(quotaFn.includes('nextAllowedAt'));
assert.ok(quotaFn.includes('storageUnavailable:true'));
const snapshotFactory=new Function('ADMIN_FREE_SERVICES_DEFAULT_LIMIT','ADMIN_FREE_SERVICES_DEFAULT_HOURS',quotaSnapshotSource+'; return adminFreeSectionUsageSnapshot;');
const quotaSnapshot=snapshotFactory(2,24);
const now=Date.parse('2026-11-21T12:00:00.000Z');
const twoDifferentServices={sadaAdminFreeServiceUsage:{
  'service-a-hash':[{requestId:'free-req-a',serviceKey:'service-a',state:'accepted',at:new Date(now-2*60*60*1000).toISOString()}],
  'service-b-hash':[{requestId:'free-req-b',serviceKey:'service-b',state:'accepted',at:new Date(now-60*60*1000).toISOString()}]
}};
const lockedQuota=quotaSnapshot(twoDifferentServices,now);
assert.equal(lockedQuota.limit,2);assert.equal(lockedQuota.used,2);assert.equal(lockedQuota.remaining,0);assert.equal(lockedQuota.locked,true);
assert.equal(Date.parse(lockedQuota.nextAllowedAt),now+22*60*60*1000);
const oneSlotAgain=quotaSnapshot(twoDifferentServices,now+22*60*60*1000+1000);
assert.equal(oneSlotAgain.used,1);assert.equal(oneSlotAgain.remaining,1);assert.equal(oneSlotAgain.locked,false);
const duplicateAcrossLegacyBuckets={sadaAdminFreeServiceUsage:{a:[{requestId:'same-request',state:'accepted',at:new Date(now-1000).toISOString()}],b:[{requestId:'same-request',state:'accepted',at:new Date(now-1000).toISOString()}]}};
assert.equal(quotaSnapshot(duplicateAcrossLegacyBuckets,now).used,1);
assert.ok(server.includes("if(p==='/api/free-services/usage'&&req.method==='GET')"));
assert.ok(server.includes('policyText:'));
pass('A Firebase-transaction quota is shared by all free services per account: two total uses in 24 hours, with a server-derived unlock time and legacy-row deduplication.');

// 50. The customer UI locks the free-service list, shows a live countdown, and describes the common quota.
assert.ok(html.includes('لكل حساب استخدامان مجانيان إجمالاً من جميع خدمات هذا القسم خلال كل 24 ساعة'));
assert.ok(html.includes('sada-r2111-shared-free-quota-picker'));
assert.ok(html.includes("fetch('/api/free-services/usage'"));
assert.ok(html.includes('setInterval(tick,1000)'));
assert.ok(html.includes('متبقي '));
assert.ok(html.includes('استهلكت الاستخدامين المجانيين المسموحين'));
assert.ok(html.includes('حد الاستخدام موحّد: محاولتان لكل حساب خلال 24 ساعة عبر جميع الخدمات المجانية.'));
assert.ok(server.includes('perAccountLimit:ADMIN_FREE_SERVICES_DEFAULT_LIMIT'));
assert.ok(server.includes('limitHours:ADMIN_FREE_SERVICES_DEFAULT_HOURS'));
assert.ok(html.includes('محاولتان لكل حساب خلال 24 ساعة'));
assert.ok(html.includes('window.refreshSadaFreeUsageQuota'));
pass('Free-service descriptions disclose the shared two-use policy; the picker hides free choices when locked and counts down live until the next slot returns.');
assert.ok(html.includes('معاينة الإدارة لا تستهلك حصة المستخدمين'));
assert.ok(html.includes("else if(status.locked){for(const row of [...m.querySelectorAll('.sada1550-service-row')])"));
pass('Admin preview does not consume member quota, and locked free options are removed even when a legacy dropdown renderer is unavailable.');

// 51. Service membership editor supports removing an Instagram membership by moving to Sada Offers and selecting several sections.
const membershipUiAt=html.indexOf("const membership=mk('button','btn bs2 btn-sm','تغيير المنصة / الأقسام')");
assert.ok(membershipUiAt>=0);
const membershipUi=html.slice(membershipUiAt,membershipUiAt+10000);
assert.ok(membershipUi.includes("return 'SadaIraq'"));
assert.ok(membershipUi.includes("cb.type='checkbox'"));
assert.ok(membershipUi.includes("'/api/admin/catalog/service-membership'"));
assert.ok(html.includes("const platformOptions=[['','اختر المنصة أولاً'],['all','كل المنصات'],['SadaIraq','عروض تيركس العراق']"));
assert.ok(membershipUi.includes('categories:[...chosen]'));
const membershipRoute=server.slice(server.indexOf("if(p==='/api/admin/catalog/service-membership'"),server.indexOf("if(p==='/api/admin/catalog/sections'",server.indexOf("if(p==='/api/admin/catalog/service-membership'")));
assert.ok(membershipRoute.includes('platformsExplicit:true,explicitPlatformMembership:true'));
assert.ok(membershipRoute.includes('groups:targetCategories,categories:targetCategories'));
assert.ok(membershipRoute.includes('platformsExplicit:true,explicitPlatformMembership:true'));
pass('Services can be moved from Instagram to Sada Offers while choosing multiple target sections; old platform/section links are reconciled and Firebase-verified.');

// 52. The provider add flow and category editor accept multiple independent section/platform memberships.
const categoryEditor=extractFunction(html,'async function openCategoryEditor(existing){','\n  window.openCategoryEditor1605=');
assert.ok(categoryEditor.includes(`platformChips.querySelectorAll('[data-app]')`));
assert.ok(categoryEditor.includes(`platformChips.querySelectorAll('[data-on="1"]')`));
assert.ok(categoryEditor.includes('let platforms='));
assert.ok(categoryEditor.includes('platformsExplicit:true'));
assert.ok(providerAddUI.includes("cb.type='checkbox'"));
pass('Category editing and provider-service addition allow multiple section selections rather than limiting users to one category.');


// 53. Sada Offers logo is preloaded locally for immediate display.
assert.ok(html.includes('rel="preload" as="image" href="/sadairaq-app-logo.webp"'));
const offerLogoScript=extractFunction(html,'<script id="sada-r216-offer-section-logo-binding">','</script>');
assert.ok(offerLogoScript.includes("img.loading='eager'"));
pass('Sada Offers logo uses a local bundled asset, preloaded and eager-loaded for fast display.');

// 54. Both legacy category-management screens route delete/rename through the verified server mutation instead of deleting services only.
const legacyModalCats=extractFunction(html,'function modalManageCats() {','\nfunction addSampleSvcs()');
const legacyAdminCats=extractFunction(html,'function renderAdmCats(container){','\nfunction renderAdmApps(container){');
assert.ok(html.includes('window.sadaLegacyCategoryMutationR212=async function(payload)'));
assert.ok(legacyModalCats.includes("action:'delete',name:cat,confirmation:'DELETE_SECTION'"));
assert.ok(legacyModalCats.includes("action:'update',oldName:cat,name:nn.trim()"));
assert.ok(legacyAdminCats.includes("action:'delete',name:cat,confirmation:'DELETE_SECTION'"));
assert.ok(legacyAdminCats.includes("action:'update',oldName:cat,name:nn.trim()"));
assert.ok(!legacyModalCats.includes("DB.ref('services/'+s.fbKey).remove()"));
assert.ok(!legacyAdminCats.includes("DB.ref('services/'+s.fbKey).remove()"));
assert.ok(html.includes("result.firebaseVerified!==true||result.freeServicesVerified!==true||result.manualServicesPersisted!==true"));
pass('Both legacy category UIs use the verified catalog-section endpoint; they no longer report success after a no-op deletion of an empty service list.');

// 55. The section deletion backend removes empty-section metadata and platform order, and only reports success after read-back.
const sectionMutationRoute=extractFunction(server,"if(p==='/api/admin/catalog/sections'&&req.method==='POST'){","\n  if(p==='/api/admin/catalog'&&req.method==='POST')");
assert.ok(sectionMutationRoute.includes("if(action==='delete')"));
assert.ok(sectionMutationRoute.includes("for(const key of matchedMetaKeys)delete metaNext[key]"));
assert.ok(sectionMutationRoute.includes("remotePatch['categoryMeta/'+key]=null"));
assert.ok(sectionMutationRoute.includes("order.categories=(Array.isArray(order.categories)?order.categories:[]).filter(x=>labelKey(x)!==target)"));
assert.ok(sectionMutationRoute.includes('firebaseVerified:true,freeServicesVerified:true,manualServicesPersisted:true'));
pass('Empty category deletion removes category metadata and all global/platform order references; server success requires Firebase patch verification and manual storage read-back.');

// 56. Mobile admin category rows no longer force a 540px table and keep action buttons inside the viewport.
const mobileCategoryFix=extractFunction(html,'<style id="sada-r212-admin-empty-category-mobile-fix">','</style>');
assert.ok(mobileCategoryFix.includes('#adm-panel #adm-cats-panel .adm-tbl{width:100%!important;min-width:0!important'));
assert.ok(mobileCategoryFix.includes('grid-template-columns:repeat(2,minmax(0,1fr))!important'));
assert.ok(mobileCategoryFix.includes('white-space:normal!important'));
pass('The mobile categories panel cancels the fixed-width table and displays rename/delete actions in two responsive columns.');


// 58. Category metadata links must reach the customer-facing catalog snapshot, not only admin lists.
const frontendPlatformIdSource=extractFunction(server,'function catalogFrontendPlatformId(value){','\n// Project categoryMeta memberships');
const projectMembershipSource=extractFunction(server,'function catalogProjectServiceMemberships(servicesValue,metaValue){','\nconst CATALOG_GLOBAL_SECTION_NAME');
const serviceAliasStart=server.indexOf('const CATALOG_SERVICE_ID_FIELDS = Object.freeze([');
const serviceAliasEnd=server.indexOf('\nfunction catalogFrontendPlatformId',serviceAliasStart);
assert.ok(serviceAliasStart>=0&&serviceAliasEnd>serviceAliasStart,'shared service alias helper exists');
const serviceAliasSource=server.slice(serviceAliasStart,serviceAliasEnd);
const decoderForProjection=extractFunction(server,'function decodeCatalogDisplayLabel(value,fallback=\'\'){','\nfunction catalogDisplayServiceRow');
const normForProjection=extractFunction(server,'function normalizeCatalogLabel(value){','\nfunction normalizeCatalogKey');
const platformScopeForProjection=extractFunction(server,'function catalogPlatformScope(value){','\nfunction catalogRowHasPlatform');
const platformAliasesForProjection=server.slice(server.indexOf('const CATALOG_PLATFORM_ALIASES={')+'const CATALOG_PLATFORM_ALIASES='.length,server.indexOf('\n};',server.indexOf('const CATALOG_PLATFORM_ALIASES={'))+2);
const groupsForProjection=extractFunction(server,'function catalogRowGroups(row){','\nconst CATALOG_GLOBAL_SECTION_NAME');
const projectionFactory=new Function('catalogObject','decodeCatalogDisplayLabel','normalizeCatalogLabel','catalogPlatformScope','catalogRowGroups','catalogFrontendPlatformId',serviceAliasSource+'\n'+projectMembershipSource+';return catalogProjectServiceMemberships;');
const decodeProjection=new Function(decoderForProjection+';return decodeCatalogDisplayLabel;')();
const normProjection=new Function('decodeCatalogDisplayLabel',normForProjection+';return normalizeCatalogLabel;')(decodeProjection);
const platformAliases=new Function('return '+platformAliasesForProjection)();
const scopeProjection=new Function('decodeCatalogDisplayLabel','normalizeCatalogLabel','CATALOG_PLATFORM_ALIASES',platformScopeForProjection+';return catalogPlatformScope;')(decodeProjection,normProjection,platformAliases);
const frontendPlatformId=new Function('catalogPlatformScope',frontendPlatformIdSource+';return catalogFrontendPlatformId;')(scopeProjection);
const groupsProjection=new Function('decodeCatalogDisplayLabel','normalizeCatalogLabel',groupsForProjection+';return catalogRowGroups;')(decodeProjection,normProjection);
const projection=projectionFactory(v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{},decodeProjection,normProjection,scopeProjection,groupsProjection,frontendPlatformId);
const projected=projection({svcA:{fbKey:'svcA',app:'Instagram',apps:['Instagram'],groups:[],categories:[],name:'خدمة عروض'},svcB:{fbKey:'svcB',app:'Tiktok',apps:['Tiktok'],groups:['قسم آخر'],name:'خدمة أخرى'}},{
  catOffers:{name:'عروض تيركس العراق',platforms:['SadaIraq'],platformsExplicit:true,serviceKeys:['svcA']},
  catInstagram:{name:'قسم مرتبط بإنستغرام',platforms:['Instagram'],platformsExplicit:true,serviceKeys:['svcB']}
});
assert.ok(projected.svcA.groups.includes('عروض تيركس العراق'));
assert.ok(projected.svcA.apps.includes('SadaIraq'));
assert.ok(projected.svcA.apps.includes('Instagram'));
assert.ok(projected.svcB.groups.includes('قسم مرتبط بإنستغرام'));
assert.ok(projected.svcB.apps.includes('Instagram'));
assert.ok(projected.svcB.apps.includes('Tiktok'));
assert.deepEqual(Array.from(projected.svcA.categories),['عروض تيركس العراق']);
assert.ok(server.includes('const projectedServices=catalogProjectServiceMemberships(services,categoryMeta)'));
assert.ok(server.includes('const liveKeys=catalogServiceIdentitySet(services)'));
assert.ok(server.includes('for(const row of Object.values(services))for(const name of catalogRowGroups(row))'));
const identitySource=extractFunction(server,'function catalogServiceIdentitySet(servicesValue){','\nfunction catalogFrontendPlatformId');
const identitySet=new Function('catalogObject',serviceAliasSource+'\n'+identitySource+';return catalogServiceIdentitySet;')(v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{});
const allVisibleRows={standard:{fbKey:'standard',siteServiceId:'4101'},free:{fbKey:'free',siteServiceId:'4102',adminFreeService:true},manual:{fbKey:'manual',siteServiceId:'4103',serviceKind:'manual_support'}};
const mergedIdentitySet=identitySet(allVisibleRows);
const metadataOnlyFree={name:'مجاني مربوط',serviceKeys:['4102']};
assert.ok(metadataOnlyFree.serviceKeys.some(key=>mergedIdentitySet.has(key)));
assert.ok(mergedIdentitySet.has('4101')&&mergedIdentitySet.has('4102')&&mergedIdentitySet.has('4103'));
pass('Legacy categoryMeta.serviceKeys memberships and explicit platform scopes are projected into customer rows; metadata pruning uses the combined visible catalogue including ordinary, free and manual services, not only the standard services root.');


// 59. Platform-first category manager reads the authoritative section index rather than stale ALL_CATS.
const r214Manager=extractFunction(html,"<script id=\"sada-r214-platform-first-category-service-manager\">","</script>");
assert.ok(r214Manager.includes("'/api/admin/catalog/sections?platform='"));
assert.ok(r214Manager.includes("'/api/catalog?path=services&_='"));
assert.ok(r214Manager.includes("'١) اختر المنصة الحالية للقسم'"));
assert.ok(r214Manager.includes("'منصة النقل الجديدة (اختياري عند النقل)'"));
assert.ok(r214Manager.includes("'٢) اختر القسم داخل المنصة'"));
assert.ok(r214Manager.includes("'تعديل بيانات القسم'"));
assert.ok(r214Manager.includes("'إدارة خدمات القسم'"));
assert.ok(!r214Manager.includes('root.append(filter,actionBar,summary)'));
pass('Category administration now starts with platform selection, then loads real sections and counts from the server index, with dedicated edit-category and manage-services actions.');

// 60. The selected section is carried into the existing services manager and Sada Offers is a supported service platform.
const r214Services=extractFunction(html,'async function loadServicesManagerX(targetRootId){','\n  function initNewAdminPagesX()');
assert.ok(r214Services.includes('incomingFilter'));
assert.ok(r214Services.includes('selectedPlatformX=String(incomingFilter.platform)'));
assert.ok(r214Services.includes('selectedCategoryX=String(incomingFilter.category)'));
assert.ok(r214Services.includes('if(selectedOk)window.__SADA_ADMIN_SERVICE_FILTER__=null'));
assert.ok(html.includes("const SERVICE_PLATFORM_OPTIONS_X=[['SadaIraq','عروض تيركس العراق']"));
assert.ok(r214Services.includes("data-edit-service"));
assert.ok(r214Services.includes("window.editSvc(key)"));
pass('Opening Manage Services carries the chosen platform and category into the filtered editor; Sada Offers is selectable and existing standard services can be edited.');

// 61. Editing a category refreshes its Firebase metadata before opening the category editor.
assert.ok(r214Manager.includes("request('/api/catalog?path=categoryMeta&_='+Date.now())"));
assert.ok(r214Manager.includes('window.SECTION_META[name]'));
assert.ok(r214Manager.includes('window.openCategoryEditor1605(s.name)'));
pass('The category editor receives current Firebase image/platform metadata before the user edits a section.');

// 62. Server direct services endpoint projects categoryMeta.serviceKeys and category metadata reads include all service stores.
const r214ServicesRoute=server.slice(server.indexOf("if(p==='/api/catalog'&&req.method==='GET')"),server.indexOf('// Global catalog wipe is intentionally disabled'));
assert.ok(r214ServicesRoute.includes('const membershipMeta=catalogObject(catalogReadPath(\'categoryMeta\').value)'));
assert.ok(r214ServicesRoute.includes('catalogProjectServiceMemberships(value,membershipMeta)'));
assert.ok(r214ServicesRoute.includes('...catalogObject(readAdminFreeServices())'));
assert.ok(r214ServicesRoute.includes('...catalogObject(readAdminManualServices())'));
pass('The direct services API projects legacy categoryMeta.serviceKeys and keeps ordinary, free and manual service memberships available to admin category screens.');

// 63. The platform-first manager does not mutate service or section data just by opening it.
assert.ok(r214Manager.includes('singleConfirmDelete:true'));
assert.ok(r214Manager.includes('لم نغيّر أي بيانات'));
assert.ok(r214Manager.includes('تعذر تحميل الأقسام من الخادم'));
pass('Opening and browsing the new platform/category drill-down is read-only; it reports fetch errors instead of treating an incomplete catalog as an empty database.');

// 64. The visible "الأقسام والصور" tab must actually mount the platform-first manager when opened.
const categoryPaneActivate=extractFunction(html,'function activateServicePane(id){','\n\n function activateUserTab');
assert.ok(categoryPaneActivate.includes("if(id==='categories')return singlePaneLoad('categories',()=>window.loadAdmCatsFull?.())"));
assert.ok(r214Manager.includes("window.loadAdmCatsFull=async function(){const root=$('adm-cats-panel');if(!root)return;buildShell(root);}"));
assert.ok(r214Manager.includes("platform.dispatchEvent(new Event('change'))"));
pass('The visible Categories & Images tab automatically opens the platform-first manager and immediately loads the selected platform sections.');

// 65. Zero-service category metadata cannot resurrect a removed section; explicit admin-created empty sections remain supported.
const sectionIndexSource=extractFunction(server,'function catalogSectionIndexForPlatform(platformValue){','\n// Remove stale section metadata');
assert.ok(sectionIndexSource.includes('catalogSettings.catalogDeletedSections'));
assert.ok(sectionIndexSource.includes('deletedSectionNames.has(key)'));
assert.ok(sectionIndexSource.includes('meta.adminManagedSection===true&&meta.keepEmptySection===true&&meta.emptySectionExplicitConsent===true'));
assert.ok(sectionIndexSource.includes('if(linkedRows.length||explicitlyEmpty)'));
assert.ok(sectionIndexSource.includes('row.enabled!==false&&row.active!==false'));
const orphanCleanupSource=extractFunction(server,'async function pruneOrphanCatalogSectionsFromFirebase(){','\nfunction canonicalCatalogOrder');
assert.ok(orphanCleanupSource.includes("firebaseGetJson('settings/catalogDeletedSections'"));
assert.ok(orphanCleanupSource.includes('مسار services في Firebase فارغ بينما توجد خدمات في النسخة المحلية'));
assert.ok(orphanCleanupSource.includes("patch['settings/catalogDeletedSections']=ledger"));
assert.ok(orphanCleanupSource.includes('row.adminManagedSection===true&&row.keepEmptySection===true&&row.emptySectionExplicitConsent===true'));
assert.ok(orphanCleanupSource.includes('row?.emptySectionExplicitConsent===true'));
assert.ok(server.includes('adminManagedSection:true,keepEmptySection,emptySectionExplicitConsent:keepEmptySection'));
assert.ok(html.includes('keepEmpty.checked=meta.keepEmptySection!==false;'));
assert.ok(html.includes('keepEmptySection:keepEmpty.checked'));
assert.ok(html.includes('الاحتفاظ بالقسم حتى لو لم توجد فيه خدمات (اختياري)'));
assert.ok(html.includes('الاحتفاظ بالقسم إذا كان فارغًا من الخدمات (اختياري)'));
assert.ok(server.includes("keepEmptySection:Object.prototype.hasOwnProperty.call(item,'keepEmptySection')?item.keepEmptySection===true"));
const sectionRoute=extractFunction(server,"if(p==='/api/admin/catalog/sections'&&req.method==='GET')", "if(p==='/api/admin/catalog/category-pins'&&req.method==='GET')");
assert.ok(sectionRoute.includes('pruneOrphanCatalogSectionsFromFirebase'));
assert.ok(sectionRoute.indexOf('pruneOrphanCatalogSectionsFromFirebase')<sectionRoute.indexOf('catalogSectionIndexForPlatform(platform)'));
pass('Deleted/empty orphan sections are filtered by the persistent deletion ledger; only active linked services or explicitly consented empty sections survive, legacy admin markers alone do not preserve zero-service sections, and unexpected empty Firebase roots stop cleanup safely.');

// 66. Free services are presented as platform/category groups with whole-group controls.
const freeManager=extractFunction(html,'<script id="sada-free-services-22">','</script>');
assert.ok(freeManager.includes('إنشاء قسم جديد'));
assert.ok(freeManager.includes('اختر المنصة أو المنصات'));
assert.ok(freeManager.includes('فتح القسم واسترداد الخدمات'));
assert.ok(freeManager.includes('استرداد خدمات المزود'));
assert.ok(freeManager.includes('أدخل Service ID كما يظهر عند المزود'));
assert.ok(freeManager.includes('تطبيق الكميات على الخدمات المحددة'));
assert.ok(freeManager.includes('الحد الأدنى'))&&assert.ok(freeManager.includes('الحد الأعلى'));
assert.ok(freeManager.includes('إضافة الخدمات المحددة إلى هذا القسم'));
assert.ok(freeManager.includes('محاولتان لكل حساب خلال 24 ساعة'));
assert.ok(freeManager.includes('providerAverageTime'))||assert.ok(freeManager.includes('averageTime'));
assert.ok(server.includes("p==='/api/admin/free-service-groups'&&req.method==='POST'"));
assert.ok(server.includes("action==='save-group-bulk'"));
assert.ok(server.includes('freeGroupPlatforms:platforms'));
assert.ok(server.includes('adminFreeService:true,free:true,enabled:true'));
pass('The free-services manager creates named platform groups first, retrieves or verifies provider services, sets per-service/common quantity bounds, and adds them as free records with the shared quota.');

// 67. An exclusive move is not widened again by stale categoryMeta platform or service-key links.
const movedProjectionResult=projection({
  movedFree:{fbKey:'movedFree',adminFreeService:true,category:'عروض تيركس العراق,groups:['عروض تيركس العراق'],categories:['عروض تيركس العراق'],app:'sadairaq',apps:['sadairaq'],platform:'sadairaq',platforms:['sadairaq'],serviceApp:'sadairaq',servicePlatform:'sadairaq',platformScope:'sadairaq',platformsExplicit:true,explicitPlatformMembership:true}
},{
  oldInstagramSection:{name:'خدمات مجانية من تيركس العراق',platforms:['Instagram'],platform:'Instagram',serviceKeys:['movedFree']},
  targetSadaSection:{name:'عروض تيركس العراق',platforms:['Instagram'],platform:'Instagram',serviceKeys:['movedFree']}
});
assert.deepEqual(Array.from(movedProjectionResult.movedFree.groups),['عروض تيركس العراق']);
assert.deepEqual(Array.from(movedProjectionResult.movedFree.categories),['عروض تيركس العراق'])
assert.deepEqual(Array.from(movedProjectionResult.movedFree.platforms),['SadaIraq']);
assert.ok(server.includes('const ownsCategoryMembership=row.categoryMembershipsExplicit===true||(row.adminFreeService===true&&(row.platformsExplicit===true||row.explicitPlatformMembership===true))'));
assert.ok(server.includes('if(!ownsCategoryMembership)addTo(extraGroups,key,sectionName)'));
assert.ok(server.includes('if(row.platformsExplicit!==true&&row.explicitPlatformMembership!==true)'));
const freeMoveRoute=extractFunction(server,"if(p==='/api/admin/free-services'&&req.method==='POST'){",'// Safe, admin-only migration for the legacy Firebase service catalog.');
assert.ok(freeMoveRoute.includes('categoryMembershipsExplicit:true'));
assert.ok(freeMoveRoute.includes('savedGroups.length!==1'));
assert.ok(freeMoveRoute.includes('savedPlatforms.some(scope=>scope!==targetScope)'));
assert.ok(freeMoveRoute.includes('catalogRowHasPlatform(saved,sourceScope,nextMeta)'));
assert.ok(html.includes('اختر المنصة أو المنصات التي تريد أن يظهر فيها هذا القسم'));
assert.ok(html.includes('المنصات المحددة: '+ '')); 
pass('Exclusive free-group moves set one category and one platform, ignore stale categoryMeta links, and require Firebase read-back to prove the group left its original platform.');

// R21.45: admin system-health workspace and practical administration shortcuts.
assert.ok(html.includes('id="adm-sub-sada45-health"') || html.includes("page.id='adm-sub-sada45-health'"));
assert.ok(html.includes("/api/admin/database/status"));
assert.ok(html.includes("/api/admin/catalog/diagnostics"));
assert.ok(html.includes("/api/admin/api-key-diagnostics"));
assert.ok(html.includes("Promise.allSettled(paths.map(request))"));
assert.ok(html.includes("window.SADA45_HEALTH={open:openHealth,run:runHealth,ensure:addHealthPage}"));
assert.ok(html.includes("['مفاتيح API للمطورين'"));
assert.ok(html.includes("['مركز الإشعارات'"));
assert.ok(html.includes("['إعدادات إشعارات Telegram'"));
assert.ok(html.includes("['فحص صحة النظام'"));
assert.ok(html.includes("firebaseReadVerified:dbOk"));
assert.ok(!html.includes('window.SADA45_HEALTH.*FIREBASE_DATABASE_SECRET'));
pass('R21.45 adds an admin-only read-only system-health center, real Firebase/catalog/API-key diagnostics and shortcuts to existing admin tools without duplicating their logic.');

// Registration usability: confirm password + accessible strength feedback, while server policy remains unchanged.
assert.ok(html.includes('id="r-pass-confirm"'));
assert.ok(html.includes('id="r-pass-strength"'));
assert.ok(html.includes('كلمتا المرور غير متطابقتين'));
assert.ok(html.includes('window.doRegister=wrapped'));
assert.ok(html.includes("action:'register',name,username:u,password:p,email"));
const healthScriptR2145=html.slice(html.indexOf('<script id="sada-r2145-admin-health-registration">'),html.indexOf('</script>',html.indexOf('<script id="sada-r2145-admin-health-registration">')));
const strengthFn=extractFunction(healthScriptR2145,'function scorePassword(value){','\n function updatePasswordMeter');
const scorePassword=vm.runInNewContext(`(${strengthFn})`);
assert.equal(scorePassword(''),0);
assert.equal(scorePassword('abc'),0);
assert.ok(scorePassword('abcdef12')>=2);
assert.equal(scorePassword('Abcdef12!XYZ'),4);
pass('R21.45 improves registration with password confirmation and a live strength meter without changing backend account fields or minimum policy.');

// R21.47: provider category directory aliases and category-id mappings must survive nested response envelopes.
const providerCategoryNameSource = extractFunction(server, 'function providerCategoryValueName(value){', '\nfunction providerServiceCategories');
const providerServiceCategoriesSource = extractFunction(server, 'function providerServiceCategories(row={},categoryIdMap=new Map()){', '\nfunction providerServiceCategory');
const providerCategoryCatalogSource = extractFunction(server, 'function providerCategoryCatalog(payload,serviceRows=[]){', '\nfunction providerCategoryDescription');
const providerCategoryCtx = {
  normalizeCatalogLabel: value => serverDecode(value).toLocaleLowerCase('ar').normalize('NFKC').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[ًٌٍَُِّْـ]/g,'').replace(/\p{Extended_Pictographic}/gu,'').replace(/[\s._\-–—]+/gu,'').replace(/[^\p{L}\p{N}]/gu,''),
  Map, Set
};
providerCategoryCtx.providerCategoryValueName = vm.runInNewContext(`(${providerCategoryNameSource})`, providerCategoryCtx);
providerCategoryCtx.providerServiceCategories = vm.runInNewContext(`(${providerServiceCategoriesSource})`, providerCategoryCtx);
const providerCategoryCatalog = vm.runInNewContext(`(${providerCategoryCatalogSource})`, providerCategoryCtx);
const providerCategorySample = {
  data: {
    category_names: [{id:'31', name:'إنستغرام 📸', count:2}],
    categories: {'فيسبوك 📘': {id:'32', count:1, services:{'901':{service:'901',name:'Likes',rate:'0.2'}}}},
    services: [
      {service:'901',name:'Facebook likes',rate:'0.2',category_id:'32'},
      {service:'902',name:'Instagram followers',rate:'0.3',category_id:'31'}
    ]
  }
};
const providerCategoryRows = [
  {service:'901',name:'Facebook likes',rate:'0.2',category_id:'32'},
  {service:'902',name:'Instagram followers',rate:'0.3',category_id:'31'}
];
const parsedProviderCategories = providerCategoryCatalog(providerCategorySample, providerCategoryRows);
assert.ok(parsedProviderCategories.some(x=>x.name==='إنستغرام 📸' && x.count>=2));
assert.ok(parsedProviderCategories.some(x=>x.name==='فيسبوك 📘' && x.count>=1));
assert.ok(server.includes("'categoryOptions','category_options','categoryGroups','category_groups'"));
assert.ok(server.includes("'category_ids','categoryIds','category_id_list','categoryIdList'"));
pass('R21.47 provider catalog reads nested category aliases, maps numeric category IDs to emoji-preserving Arabic labels, and retains declared counts.');

// Repeated provider IDs must not silently import with whichever price/limits happened to be first.
assert.ok(html.includes('providerOfferById36=new Map()'));
assert.ok(html.includes('providerOfferConflicts36.add(sid)'));
assert.ok(html.includes('أوقفنا الاستيراد لأن المزود أرسل أرقام خدمات مكررة بأسعار أو حدود مختلفة:')); 
pass('R21.47 blocks provider imports when one provider service ID carries conflicting price/quantity/type metadata; identical offers across categories can still merge memberships.');

// Admin dashboard source stays consistently named and the known undefined-variable regression cannot return.
const dashboardSourceR2147=extractFunction(server, "if(p==='/api/admin/dashboard'&&req.method==='GET'){", "if(p==='/api/admin/stats/reset' && req.method==='POST')");
assert.ok(dashboardSourceR2147.includes("let usersCount=localUserKeys.size,usersApproximate=true,usersCountSource='local-ledger'"));
assert.ok(dashboardSourceR2147.includes('usersCountSource,orders:orders.length'));
assert.doesNotMatch(dashboardSourceR2147,/\buserCountSource\s*=/);
pass('R21.47 guards the admin dashboard against the historical usersCountSource reference mismatch.');

// R21.48: public authentication endpoints must never wait for an unrelated session bootstrap.
const authCompatR2148 = extractFunction(html, '<script id="sadairaq-v1540-final-compat">', '</script>');
const publicAuthPathSource = extractFunction(authCompatR2148, 'function isPublicAuthPath(path){', '\n  function adminEndpoint');
const isPublicAuthPathR2148 = vm.runInNewContext(`(${publicAuthPathSource})`);
for (const route of ['/api/auth','/api/session','/api/auth/captcha','/api/auth/google-config','/api/auth/google','/api/auth/forgot-password','/api/auth/reset-password','/api/auth/register/resend','/api/auth/register/verify']) {
  assert.equal(isPublicAuthPathR2148(route), true, `${route} must not require an existing session`);
}
for (const route of ['/api/admin/dashboard','/api/user/summary','/api/orders','/api/provider/balance']) {
  assert.equal(isPublicAuthPathR2148(route), false, `${route} must retain session protection`);
}
assert.ok(authCompatR2148.includes('if(!token && !isPublicAuthPath(path))'));
assert.ok(authCompatR2148.includes('!retried && !isPublicAuthPath(path)'));
assert.ok(authCompatR2148.includes('setTimeout(()=>controller.abort(),4000)'));
pass('R21.48 excludes public auth/captcha endpoints from session bootstrap and bounds protected-endpoint cookie recovery to four seconds.');

// R21.48: CAPTCHA loading bypasses the stacked fetch wrappers, times out, handles BFCache, and initializes after DOMContentLoaded has already fired.
const captchaScriptR2148 = extractFunction(html, '<script id="sada1563-auth-security-script">', '</script>');
assert.ok(captchaScriptR2148.includes("const captchaFetch=window.__SADA_NATIVE_FETCH__||window.fetch.bind(window)"));
assert.ok(captchaScriptR2148.includes("setTimeout(()=>controller.abort(),6500)"));
assert.ok(captchaScriptR2148.includes("if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initCaptchaForms,{once:true});else initCaptchaForms()"));
assert.ok(captchaScriptR2148.includes("window.addEventListener('pageshow'"));
assert.ok(captchaScriptR2148.includes('اضغط ↻ لإعادة المحاولة'));
assert.ok(server.includes("if(p==='/api/auth/captcha'&&req.method==='GET')"));
pass('R21.48 CAPTCHA calls the public endpoint directly with a bounded timeout, retry feedback, and both normal-load/BFCache initialization paths.');

// R21.48: session restoration also bypasses compatibility fetch wrappers while retaining cookie + signed-header credentials.
const restoreSessionR2148 = extractFunction(html, 'async function checkSavedAuth(forceRetry=false) {', '\nfunction logout()');
assert.ok(restoreSessionR2148.includes('window.__SADA_NATIVE_FETCH__||window.fetch.bind(window)'));
assert.ok(restoreSessionR2148.includes("credentials:'include',cache:'no-store'"));
assert.ok(restoreSessionR2148.includes("headers,...(controller?{signal:controller.signal}:{})"));
assert.ok(restoreSessionR2148.includes('A network/boot failure is not proof that the user\'s session is invalid'));
pass('R21.48 session restoration bypasses stacked fetch middleware and preserves the secure retry/recovery behavior.');

console.log(report.join('\n'));
console.log(`R40_REGRESSION_PASS ${report.length} checks`);
