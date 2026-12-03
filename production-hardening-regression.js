const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const rules=JSON.parse(fs.readFileSync(path.join(root,'database.rules.json'),'utf8')).rules;
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
let passed=0;const pass=m=>{passed++;console.log('PASS',m)};

// The Admin credential must exist in the release but this suite never opens or parses it.
assert.ok(fs.existsSync(path.join(root,'admin-auth.json')));
const pre=String(pkg.scripts?.preflight||'');
assert.ok(pre.includes("admin-auth.json"));
assert.ok(!pre.includes("readFileSync(\"admin-auth.json\""));
assert.ok(!pre.includes("tests/r40-regression.js"));
assert.ok(!pre.includes("node scripts/preflight.js"));
assert.ok(!pre.includes("--check scripts/preflight.js"));
assert.equal(pkg.engines.node, '>=22.23.0 <23');
const primary=fs.readFileSync(path.join(root,'tests/r40-regression.js'),'utf8');
assert.ok(!primary.includes("readFileSync(path.join(root,'admin-auth.json')"));
pass('Admin credential file presence checked only; its content is not read or modified by test/preflight.');

// Customer catalogue projections must be allowlisted and routes must not expose provider services.
const projection=server.slice(server.indexOf('function publicCatalogServiceRow('),server.indexOf('\nfunction publicCategoryMetaRow',server.indexOf('function publicCatalogServiceRow(')));
assert.ok(projection.includes("'sellingUsd'"));
for(const k of ['providerId','providerServiceId','providerRateUsd','smmRateUsd','basePrice','markupPct','providerRaw','providerName','smmpartyId'])assert.ok(!projection.includes("'"+k+"'"),`public projection leaked ${k}`);
assert.ok(server.includes("if((raw==='providerServices'||raw.startsWith('providerServices/'))&&!isAdmin(req))return json(res,403"));
assert.ok(server.includes("role==='admin'?{...catalogDisplayServiceRow(row),fbKey:row.fbKey||key}:publicCatalogServiceRow(row,key)"));
pass('Public service catalogue is an allowlist; provider catalog routes are admin-only.');

// User order records must not expose provider secrets or diagnostic payloads.
const orderProjection=server.slice(server.indexOf('function publicUserOrderRow('),server.indexOf('\nfunction normalizeCatalogLabel',server.indexOf('function publicUserOrderRow(')));
for(const k of ['providerId','providerServiceId','providerRateUsd','providerRaw','providerDiagnostic','grossProfitUsd'])assert.ok(orderProjection.includes("'"+k+"'"),`order projection did not strip ${k}`);
assert.ok(orderProjection.includes('delete out.providerTrackingToken')); 
assert.ok(server.includes("s.role==='admin'?orders:orders.map(publicUserOrderRow).filter(Boolean)"));
pass('Customer order API strips supplier IDs, costs, raw data and tracking tokens.');

// Public reseller API order listing must use the existing indexed per-user Firebase query,
// not read the entire /orders root and filter other customers' rows in the app process.
const apiOwnedOrdersStart=server.indexOf('async function loadApiOwnedOrders(username){');
const apiOwnedOrdersEnd=server.indexOf('\nasync function findApiOwnedOrder(',apiOwnedOrdersStart);
assert.ok(apiOwnedOrdersStart>=0&&apiOwnedOrdersEnd>apiOwnedOrdersStart,'API user-order loader must exist');
const apiOwnedOrdersCode=server.slice(apiOwnedOrdersStart,apiOwnedOrdersEnd);
assert.ok(apiOwnedOrdersCode.includes('firebaseGetUserOrders(username,12000)'));
assert.ok(!apiOwnedOrdersCode.includes("firebaseGetJson('orders'"),'API user-order loader must not read the unbounded orders root');
pass('Reseller API order reads use the indexed per-user Firebase query instead of downloading the entire order database.');


// Firebase writes must be server/admin-only for orders/payments/transfers; payment destination stays public.
assert.equal(rules.orders['$orderId']['.write'],"auth != null && auth.token.admin === true");
assert.equal(rules.payments['$paymentId']['.write'],"auth != null && auth.token.admin === true");
assert.equal(rules.asiacellTransfers['$transferId']['.write'],"auth != null && auth.token.admin === true");
assert.equal(rules.settings.walletNum['.read'],true);
assert.ok(rules.orders['.indexOn'].includes('localId'));
pass('Firebase rules block direct customer writes to orders, payments and transfers while preserving wallet destination reads.');

// Order retry must recover from stable Firebase key before upstream ADD.
const route=server.slice(server.indexOf("if(p==='/api/order/create' && req.method==='POST')"),server.indexOf("if(p==='/api/order/status' && req.method==='POST')"));
assert.ok(route.includes("firebaseGetJson('orders/'+stableOrderKey,8000)"));
assert.ok(route.indexOf("firebaseGetJson('orders/'+stableOrderKey,8000)")<route.indexOf("providerRequest(prov,{action:'add'"));
assert.ok(route.includes('duplicateReservation'));
assert.ok(route.includes("!/^[A-Za-z0-9_-]+$/.test(localId)"));
assert.ok(route.includes('payloadMismatch'));
assert.ok(route.includes("stage:'sale_below_provider_cost',siteServiceId"));
assert.ok(!route.includes("stage:'sale_below_provider_cost',providerCostUsd"));
assert.ok(!route.includes("stage:'provider_service_unavailable',siteServiceId:String(svc.siteServiceId||''),providerServiceId"));
pass('Order retries require a stable ID, reject ID reuse for a different payload, and public error messages do not reveal supplier cost or service IDs.');

// Browser must submit a Sada service ID + expected price; no provider mapping from browser.
const createPos=html.lastIndexOf('window.createProviderOrder=async function(service,link,quantity,localId)');
assert.ok(createPos>0);
const createFn=html.slice(createPos,html.indexOf('\n  // Durable order save',createPos));
assert.ok(createFn.includes('siteServiceId'));
assert.ok(createFn.includes('expectedSellingUsd'));
assert.ok(!createFn.includes('providerId,serviceId'));
assert.ok(createFn.includes("d.code==='price_changed'"));
assert.ok(createFn.includes('window.confirm('));
pass('Client sends internal service ID and confirmed price; a price change requires customer consent.');

// The server must resolve provider mapping from its own catalog and reserve wallet before upstream call.
assert.ok(route.includes('authoritativeWebsiteService('));
assert.ok(route.includes('firebaseTransaction(walletUserPath'));
assert.ok(route.indexOf('firebaseTransaction(walletUserPath')<route.indexOf("providerRequest(prov,{action:'add'"));
assert.ok(route.includes("if(!reserved)return {walletUnavailable:true"));
pass('Provider mapping and wallet reservation are server-authoritative; provider ADD is not sent before reserve succeeds.');

// Payment creation and administrative approval are both server endpoints.
const paymentRoute=server.slice(server.indexOf("if(p==='/api/payments'&&req.method==='POST')"),server.indexOf("if(p==='/api/payments/mine'&&req.method==='GET')"));
assert.ok(paymentRoute.includes('firebaseWriteJson(pathName,payment'));
assert.ok(paymentRoute.includes('firebaseGetJson(pathName,10000)'));
assert.ok(html.includes("api1603('/api/payments'"));
const apiOrderFn=server.slice(server.indexOf('async function apiCreateOrder(auth,body){'),server.indexOf('async function apiStatusForOrder(auth,order){'));
assert.ok(apiOrderFn.includes("stage:'sale_below_required_markup'"));
assert.ok(!apiOrderFn.includes("stage:'sale_below_required_markup',providerCostUsd"));
assert.ok(!apiOrderFn.includes("providerAuthErrorText(e.message)?'Provider API key rejected':apiSafeError(e)"));
pass('Payment request submission uses the server and verifies Firebase; external API order errors do not expose supplier costs or raw provider diagnostics.');

// Wallet account number is explicitly exposed for payment instructions; private markup/counters remain admin-only.
assert.equal(rules.settings.markup['.read'],"auth != null && auth.token.admin === true");
assert.equal(rules.settings.orderCounter['.read'],"auth != null && auth.token.admin === true");
pass('Private markup/order counters remain restricted; payment destination number remains customer-readable.');


// Raw Firebase order rows contain supplier costs/IDs; customers must use the sanitized API projection only.
assert.equal(rules.orders['.read'],"auth != null && auth.token.admin === true");
assert.equal(rules.orders['$orderId']['.read'],"auth != null && auth.token.admin === true");
const finalLegacyLoader=html.slice(html.lastIndexOf('async function loadLegacyOrders59('),html.lastIndexOf('window.loadOrds=async function(silent=false)'));
assert.ok(finalLegacyLoader.includes("api55('/api/user/orders')"));
assert.ok(!finalLegacyLoader.includes("DB.ref('orders')"));
const finalCancel=html.slice(html.lastIndexOf('window.cancelOrd=async function('));
assert.ok(finalCancel.includes("api55('/api/user/orders')"));
assert.ok(finalCancel.includes("api55('/api/order/cancel'"));
pass('Raw Firebase order reads are admin-only; customer order list/cancel use the sanitized server API.');
const finalStatus=html.slice(html.lastIndexOf('window.checkSmmSt=async function('));
assert.ok(finalStatus.includes("api55('/api/user/orders')"));
assert.ok(finalStatus.includes("api55('/api/order/status'"));
const userWrite=String(rules.users['$username']['.write']||'');
for(const field of ['balance','role','passwordHash','discount','discountPct','apiKeys','isAdmin','siteBanned','banned','permissions']){
  assert.ok(userWrite.includes("newData.child('"+field+"').val() === data.child('"+field+"').val()"),`user can change protected field ${field}`);
}
pass('Final customer order status uses server APIs, and Firebase protects known financial/admin account fields from self-editing.');

// User-readable wallet profile must not store private provider mapping identifiers.
const primaryReserve=server.slice(server.indexOf("map[reservationId]={localId,amountIQD:chargeIqd,state:'reserved'"),server.indexOf("map[reservationId]={localId,amountIQD:chargeIqd,state:'reserved'")+260);
assert.ok(primaryReserve.includes('siteServiceId'));
assert.ok(!primaryReserve.includes('providerId'));
assert.ok(!primaryReserve.includes('providerServiceId'));
const manualReserve=server.slice(server.indexOf("reservations[marker]={localId:requestId,amountIQD:amount,state:'reserved'"),server.indexOf("reservations[marker]={localId:requestId,amountIQD:amount,state:'reserved'")+240);
assert.ok(!manualReserve.includes('providerId'));
const apiRequestStart=server.indexOf('const requestData={requestKey,username:auth.username');
const apiRequest=server.slice(apiRequestStart,server.indexOf(';',apiRequestStart));
assert.ok(apiRequest.includes('siteServiceId'));
assert.ok(!apiRequest.includes('providerId'));
assert.ok(!apiRequest.includes('providerServiceId'));
pass('Supplier IDs are not copied into customer-readable wallet reservations or API request records.');

// Payment submission has a Firebase transaction-based dedupe key shared by all Railway instances.
const paymentStart=server.indexOf("if(p==='/api/payments'&&req.method==='POST')");
const paymentEnd=server.indexOf("if(p==='/api/payments/mine'&&req.method==='GET')",paymentStart);
const paymentCode=server.slice(paymentStart,paymentEnd);
assert.ok(paymentCode.includes("'paymentDedupe/'+sha256("));
assert.ok(paymentCode.includes('firebaseTransaction(dedupePath'));
assert.ok(paymentCode.includes("'image|'+receiptImageIdentity"));
assert.ok(paymentCode.includes("'request|'+id"));
assert.ok(!paymentCode.includes('softBucket'));
assert.ok(paymentCode.includes('duplicateFingerprint'));
assert.ok(paymentCode.includes('sameAmount')&&paymentCode.includes('sameMethod')&&paymentCode.includes('sameSender'));
pass('Payment retry/double-submit guard is shared through a Firebase transaction.');

// Encryption must not use the Admin password or a known fallback for NEW ciphertext.
const encStart=server.indexOf('function preferredEncryptionSecret(){');
const encEnd=server.indexOf('function newApiKey()',encStart);
const encCode=server.slice(encStart,encEnd);
const encryptFn=encCode.slice(encCode.indexOf('function encryptSecret('),encCode.indexOf('function decryptSecret('));
assert.ok(!encryptFn.includes('LEGACY_PROVIDER_ENCRYPTION_SECRET'));
assert.ok(!encryptFn.includes('ADMIN_PASSWORD'));
assert.ok(encryptFn.includes('preferredEncryptionSecret'));
assert.ok(encCode.includes('function encryptionSecretCandidates()'));
assert.ok(encCode.includes('SADA_ENCRYPTION_KEY_PREVIOUS'));
assert.ok(encCode.includes('function secretEnvelopeUsesActiveKey(blob)'));
pass('New integration-secret encryption uses only the active stable key; legacy and previous keys are decrypt-only and can be staged for safe rotation.');

(async()=>{
  // Exercise the actual resolver against a server-owned service record. The newest browser
  // submits the Sada site ID as both serviceId and firebaseServiceKey; it is not the supplier ID.
  const resolverStart=server.indexOf('async function authoritativeWebsiteService(');
  const resolverEnd=server.indexOf('\n\nfunction internalApiServices',resolverStart);
  assert.ok(resolverStart>=0&&resolverEnd>resolverStart,'authoritative order resolver must be present');
  const resolverSource=server.slice(resolverStart,resolverEnd);
  const standardCatalog={
    'services_key_1':{fbKey:'services_key_1',siteServiceId:'4123',id:'4123',providerId:'provider-A',providerServiceId:'998877',smmpartyId:'998877',sellingUsd:0.003,name:'Test Instagram service'}
  };
  let freeCatalog={};
  const sandbox={
    readAdminFreeServices:()=>freeCatalog,
    readJSON:(name,fallback)=>name==='services.json'?standardCatalog:fallback,
    serviceRowMatchesSiteId:(row,id)=>[row?.siteServiceId,row?.internalServiceId,row?.sadaServiceId,row?.catalogId,...(Array.isArray(row?.legacySiteServiceIds)?row.legacySiteServiceIds:[])].some(v=>String(v??'').trim()===String(id??'').trim()),
    normalizeWebsiteOrderService:(row,pid,sid,key)=>({...row,fbKey:String(row.fbKey||key||''),providerId:String(pid),providerServiceId:String(row.providerServiceId||row.smmpartyId||sid||'')}),
    findInternalApiService:()=>null
  };
  const resolve=vm.runInNewContext('('+resolverSource+')',sandbox);
  const apiOrdersStart=server.indexOf('async function loadApiOwnedOrders(username){');
  const apiOrdersEnd=server.indexOf('\nasync function findApiOwnedOrder(',apiOrdersStart);
  let indexedOwner='',indexedTimeout=0;
  const apiOrdersLoader=vm.runInNewContext('('+server.slice(apiOrdersStart,apiOrdersEnd)+')',{
    firebaseGetUserOrders:async(owner,timeout)=>{indexedOwner=String(owner);indexedTimeout=Number(timeout);return {source:'firebase-indexed',data:{mine:{id:'mine-1',user:'customer-a',createdAt:'2026-01-01T00:00:00Z'},other:{id:'other-1',user:'customer-b',createdAt:'2026-01-02T00:00:00Z'}}};},
    readJSON:()=>[],getOrderOwner:row=>String(row?.user||''),firebaseSafeKey:value=>'safe_'+String(value)
  });
  const ownedRows=await apiOrdersLoader('customer-a');
  assert.equal(indexedOwner,'customer-a');
  assert.equal(indexedTimeout,12000);
  assert.equal(ownedRows.length,1);
  assert.equal(ownedRows[0].id,'mine-1');
  assert.equal(ownedRows[0]._firebaseKey,'mine');
  pass('Reseller API order loader dynamically requests only the authenticated username and filters returned rows.');
  const banStart=server.indexOf('async function verifyCurrentUserBanStatus(username){');
  const banEnd=server.indexOf('\ntry{const _banStore',banStart);
  assert.ok(banStart>=0&&banEnd>banStart,'ban status verifier must exist');
  let banRemoteCalls=0;
  const banVerifier=vm.runInNewContext('('+server.slice(banStart,banEnd)+')',{
    SADA_ADMIN_BANNED_USERNAMES:new Set(),USER_BAN_STATUS_CACHE:new Map(),USER_BAN_STATUS_INFLIGHT:new Map(),USER_BAN_STATUS_TTL_MS:1800,
    readJSON:()=>({users:{}}),isSadaAdminBannedAccount:user=>user?.banned===true,
    findRemoteUserByUsername:async()=>{banRemoteCalls++;await new Promise(resolve=>setTimeout(resolve,25));return {username:'customer-a',user:{username:'customer-a',banned:false},firebasePath:'users/customer-a'};}
  });
  const banResults=await Promise.all(Array.from({length:10},()=>banVerifier('customer-a')));
  assert.equal(banRemoteCalls,1,'simultaneous requests must share one remote ban-status lookup');
  assert.ok(banResults.every(row=>row.banned===false&&row.known===true));
  pass('Concurrent authenticated requests coalesce the Firebase ban-status lookup per user without weakening the ban check.');
  const bySiteId=await resolve('','4123','4123');
  assert.equal(bySiteId?.siteServiceId,'4123');
  assert.equal(bySiteId?.providerId,'provider-A');
  assert.equal(bySiteId?.providerServiceId,'998877');
  const explicitSupplierId=await resolve('provider-A','998877','4123');
  assert.equal(explicitSupplierId?.providerServiceId,'998877');
  assert.equal(await resolve('provider-WRONG','4123','4123'),null,'wrong provider must not resolve');
  assert.equal(await resolve('provider-A','WRONG-SUPPLIER-ID','4123'),null,'a distinct supplier ID must still be checked');

  freeCatalog={free_key_1:{fbKey:'free_key_1',siteServiceId:'5123',id:'5123',providerId:'provider-free',providerServiceId:'free-77',smmpartyId:'free-77',adminFreeService:true,enabled:true}};
  const freeBySiteId=await resolve('','5123','5123');
  assert.equal(freeBySiteId?.siteServiceId,'5123');
  assert.equal(freeBySiteId?.providerId,'provider-free');
  assert.equal(freeBySiteId?.providerServiceId,'free-77');
  pass('Order service lookup separates Sada site IDs from supplier IDs for paid and admin-free services; explicit mismatches remain rejected.');
  console.log(`PRODUCTION_HARDENING_PASS ${passed} checks`);
})().catch(error=>{console.error(error);process.exitCode=1;});
