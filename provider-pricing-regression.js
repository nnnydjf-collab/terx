'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function extract(startText, endText) {
  const start = server.indexOf(startText);
  const end = server.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, `Unable to locate ${startText}`);
  return server.slice(start, end);
}
const helpers = extract('function serviceMarkupPct(', '\n// Firebase REST multi-path PATCH');
const pricing = vm.runInNewContext(`(()=>{
  const DEFAULT_GLOBAL_PRICING={markupPct:100};
  const FIXED_RATE=1250;
  const nowISO=()=>'2026-11-22T00:00:00.000Z';
  ${helpers}
  return {serviceMarkupPct,pricedPatch};
})()`, {Math, Number, String, Object});

// A saved per-service margin must win over a changed global default.
assert.equal(pricing.serviceMarkupPct({markupPct:50,markupMode:'service'},100),50);
const service50=pricing.pricedPatch({markupPct:50,markupMode:'service'},0.20,pricing.serviceMarkupPct({markupPct:50,markupMode:'service'},100));
assert.equal(service50.sellingUsd,0.3);
assert.equal(service50.price,375);
assert.equal(service50.markupPct,50);
assert.equal(service50.markupMode,'service');

// Legacy numeric service margins are treated as explicit rather than overwritten silently.
assert.equal(pricing.serviceMarkupPct({markupPct:37},100),37);
const legacy=pricing.pricedPatch({markupPct:37},0.20,37);
assert.equal(legacy.sellingUsd,0.274);
assert.equal(legacy.markupMode,'service');

// A row explicitly assigned to the global mode follows the current global default.
assert.equal(pricing.serviceMarkupPct({markupPct:100,markupMode:'global'},80),80);
const global=pricing.pricedPatch({markupPct:100,markupMode:'global'},0.20,80);
assert.equal(global.sellingUsd,0.36);
assert.equal(global.markupPct,80);
assert.equal(global.markupMode,'global');

// Missing per-service values fall back to the global default; older high values remain intact.
assert.equal(pricing.serviceMarkupPct({},75),75);
assert.equal(pricing.serviceMarkupPct({markupPct:1500,markupMode:'service'},100),1500);
assert.equal(pricing.pricedPatch({markupPct:1500,markupMode:'service'},0.20,1500).sellingUsd,3.2);

const sync = extract('async function runProviderPriceSync(options={})', '\nfunction isLegacyAutoImportedProviderRow');
const guard = extract('async function guardServicePrice(svc){', '\nlet PRICE_WATCH_RUNNING=false;');
const watch = extract('async function runPriceWatch(){', '\nfunction startPriceWatcher()');
const globalApply = extract('async function applyCachedGlobalMarkup(pct){', '\n// ===== Real-time provider price guard');
assert.ok(sync.includes('const rowMarkupPct=serviceMarkupPct(svc,pct)'));
assert.ok(sync.includes('priceGuardNeeds(svc,Number(base),rowMarkupPct)'));
assert.ok(sync.includes('pricedPatch(svc,Number(base),rowMarkupPct)'));
assert.ok(guard.includes('const rowMarkupPct=serviceMarkupPct(svc,cfg.pct)'));
assert.ok(guard.includes('priceGuardNeeds(svc,Number(live),rowMarkupPct)'));
assert.ok(guard.includes('pricedPatch(svc,Number(live),rowMarkupPct)'));
assert.ok(watch.includes('const rowMarkupPct=serviceMarkupPct(row,cfg.pct)'));
assert.ok(watch.includes('pricedPatch(row,Number(live),rowMarkupPct)'));
assert.ok(globalApply.includes("hasStoredMarkup&&String(s.markupMode||'').toLowerCase()!=='global'"));
assert.ok(server.includes("markupPct,markupMode:'service',basePrice:"));
assert.ok(server.includes("markupPct>1000"));
assert.ok(html.includes("markup.max='1000'"));
assert.ok(html.includes("pi.max='1000'"));
assert.ok(server.includes('Math.min(5000,Number.isFinite(Number(svc.markupPct))?Number(svc.markupPct):100)'));

console.log('PASS: per-service markup is preserved across provider sync, watcher, live order guard, and global pricing updates.');
console.log('PASS: legacy per-service margins remain stable; global rows use the global default; 0..1000 add-service limit is consistent.');
console.log('PASS: legacy stored values up to 5000 are not silently reduced by price synchronization or order validation.');
console.log('PROVIDER_PRICING_PASS 3 groups');

const guardPersist = extract('async function priceGuardPersist(pid,sid,fbKey,patch){', '\n// Automatic live-price checks may hide a service');
assert.ok(guardPersist.includes("await persistFirebaseCatalogPatch(remotePatch,{verify:true,atomic:true"));
assert.ok(guard.includes('await priceGuardPersist(pid,sid,svc.fbKey,patch)'));
assert.ok(guard.includes('await priceGuardPersist(pid,sid,svc.fbKey,availability)'));
assert.ok(watch.includes('await persistFirebaseCatalogPatch(remotePatch'));
assert.ok(globalApply.includes('await persistFirebaseCatalogPatch(patch'));
assert.ok(sync.includes('await persistFirebaseCatalogPatch(remotePatch'));
assert.ok(sync.indexOf('await persistFirebaseCatalogPatch(remotePatch') < sync.indexOf("writeCatalogNonStructuralJSON('services.json',persistRoot)"));

async function verifyPricePersistence(){
  const local={k:{providerId:'prov',providerServiceId:'svc',sellingUsd:0.2,markupPct:50,markupMode:'service'}};
  const remote={services:{k:{providerId:'prov',providerServiceId:'svc',sellingUsd:0.2,markupPct:50,markupMode:'service'}},settings:{}};
  const localSettings={};
  let shouldFail=false,remoteWriteCalls=0;
  const runtime=vm.runInNewContext(`(()=>{${guardPersist};return priceGuardPersist;})()`,{
    providerServiceKey:(row)=>String(row?.providerServiceId||''),
    catalogValuesEqual:(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null),
    firebaseGetJson:async(path)=>{const parts=path.split('/');let cursor=remote;for(const part of parts)cursor=cursor?.[part];return cursor||null;},
    persistFirebaseCatalogPatch:async(patch)=>{
      remoteWriteCalls++;
      assert.equal(local.k.sellingUsd,remote.services.k.sellingUsd,'local cache must not publish before Firebase verifies');
      if(shouldFail)throw new Error('simulated Firebase outage');
      for(const [path,value] of Object.entries(patch)){
        const parts=path.split('/');let cursor=remote;
        for(let i=0;i<parts.length-1;i++){if(!cursor[parts[i]])cursor[parts[i]]={};cursor=cursor[parts[i]];}
        cursor[parts.at(-1)]=value;
      }
    },
    withCatalogMutationLock:async(fn)=>fn(),
    appendServicePricePatch:(out,key,values)=>{for(const [field,value] of Object.entries(values))out['services/'+key+'/'+field]=value;},
    hasExplicitSiteServiceDisable:()=>false,
    isProviderConfirmedRemoved:()=>false,
    writeCatalogNonStructuralJSON:(name,value)=>Object.assign(local,value),
    readJSON:(name)=>name==='services.json'?local:(name==='catalog_settings.json'?localSettings:{}),
    writeJSON:(name,value)=>{if(name==='catalog_settings.json')Object.assign(localSettings,value);},
    invalidateCatalogSnapshotCache:()=>{},purgeCatalogServiceSnapshots:()=>{}
  });
  const ok=await runtime('prov','svc','k',{sellingUsd:0.3,price:375,providerRateUsd:0.2});
  assert.equal(ok,true);
  assert.equal(remote.services.k.sellingUsd,0.3);
  assert.equal(local.k.sellingUsd,0.3);
  shouldFail=true;
  await assert.rejects(()=>runtime('prov','svc','k',{sellingUsd:0.4}),/simulated Firebase outage/);
  assert.equal(local.k.sellingUsd,0.3,'local cache must remain unchanged when Firebase write fails');
  assert.equal(remote.services.k.sellingUsd,0.3,'remote catalog must remain unchanged when the simulated write fails');
  assert.equal(remoteWriteCalls,2);
}
verifyPricePersistence().then(()=>{
  console.log('PASS: live order price guard requires verified Firebase persistence before publishing the local price.');
  console.log('PASS: simulated Firebase write failure keeps the previous local and remote service price.');
  console.log('PASS: periodic price watcher and global markup updates persist price changes to Firebase before local cache publication.');
  console.log('PROVIDER_PRICE_PERSISTENCE_PASS 3 checks');
}).catch(error=>{console.error(error);process.exitCode=1;});


// Integrated provider security regression: provider-credential-adapter-regression.js
(function(){
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const derivedStart = server.indexOf('function firebaseDerivedEncryptionSecret(){');
const derivedEnd = server.indexOf('\nfunction preferredEncryptionSecret()', derivedStart);
assert.ok(derivedStart >= 0 && derivedEnd > derivedStart, 'Firebase-derived legacy encryption key helper must exist');
const derivedHelper = server.slice(derivedStart, derivedEnd);
const helperStart = server.indexOf('function apiCipherKey(secret)');
const helperEnd = server.indexOf('function newApiKey()', helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, 'provider encryption helpers must exist');
const credentialHelpers = server.slice(helperStart, helperEnd);
const redactionStart = server.indexOf('function redactProviderDiagnostic(value,secret=');
const redactionEnd = server.indexOf('\nasync function providerRequest(', redactionStart);
assert.ok(redactionStart >= 0 && redactionEnd > redactionStart, 'provider error redaction helper must exist');
const redactionHelper = server.slice(redactionStart, redactionEnd);
const requestStart = server.indexOf('async function providerRequest(prov,params,timeoutMs=30000){');
const requestEnd = server.indexOf('\n// Resolve saved provider credentials server-side', requestStart);
assert.ok(requestStart >= 0 && requestEnd > requestStart, 'provider request adapter must exist');
const requestFunction = server.slice(requestStart, requestEnd);

const requestLog = [];
let mockResponse = { order: 12345 };
let mockFailure = null;
let selectedEncryptionSecret = 'dedicated-test-encryption-secret-' .repeat(3);
const sandbox = {
  crypto,
  Buffer,
  URL,
  URLSearchParams,
  AbortController,
  setTimeout,
  clearTimeout,
  process: { env: {} },
  APP_VERSION: '4.0',
  preferredEncryptionSecret: () => selectedEncryptionSecret,
  firebaseServiceAccountStatus: () => ({ ok: true, value: { project_id: 'sada-test', private_key: '-----BEGIN PRIVATE KEY-----\nlegacy-test-private-key\n-----END PRIVATE KEY-----' } }),
  persistentEncryptionSecret: () => '',
  LEGACY_PROVIDER_ENCRYPTION_SECRET: 'legacy-test-secret-'.repeat(3),
  nowISO: () => '2026-11-29T00:00:00.000Z',
  usableProviderKey: value => String(value || '').trim(),
  writeJSON: () => {},
  providerReturnedError: value => !!(value && typeof value === 'object' && (value.error || value.success === false)),
  providerErrorText: value => String(value?.error || 'provider error'),
  fetchProviderWithSafeRedirects: async (url, options) => {
    requestLog.push({ url, options });
    if (mockFailure) throw mockFailure;
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify(mockResponse)
    };
  }
};
const runtime = vm.runInNewContext(`(()=>{
  const LEGACY_PROVIDER_ENCRYPTION_SECRET='legacy-test-secret-legacy-test-secret-';
  function normalizeProviderApiUrl(raw){const u=new URL(String(raw||'').trim());return u.toString().replace(/\\/$/,'');}
  ${derivedHelper}
  ${credentialHelpers}
  ${redactionHelper}
  ${requestFunction}
  return { encryptSecret, decryptSecret, secretEnvelopeUsesActiveKey, encryptionSecretCandidates, providerCredentialValue, providerStorageSnapshot, normalizeProviderRequestFormatSetting, providerRequestFormat, providerRequest, firebaseDerivedEncryptionSecret };
})()`, sandbox);

(async () => {
  // New local provider snapshots must never contain a plaintext API key.
  const plainProvider = { id: 'smmworld', name: 'SMM World', url: 'https://my.smmworld.org/api/v2', key: 'test-provider-api-key', requestFormat: 'json' };
  const stored = runtime.providerStorageSnapshot({ activeProvider: 'smmworld', providers: { smmworld: plainProvider } });
  const storedJson = JSON.stringify(stored);
  assert.equal(stored.providers.smmworld.key, undefined);
  assert.equal(stored.providers.smmworld.apiKey, undefined);
  assert.ok(stored.providers.smmworld.keyEncrypted);
  assert.ok(!storedJson.includes('test-provider-api-key'));
  assert.equal(runtime.providerCredentialValue(stored.providers.smmworld), 'test-provider-api-key');
  assert.equal(runtime.decryptSecret(stored.providers.smmworld.keyEncrypted), 'test-provider-api-key');

  // Introducing a dedicated key after the prior Firebase-derived key must not strand old secrets.
  selectedEncryptionSecret = runtime.firebaseDerivedEncryptionSecret();
  const priorDerivedCipher = runtime.encryptSecret('legacy-provider-secret');
  selectedEncryptionSecret = 'new-dedicated-encryption-key-' .repeat(3);
  assert.equal(runtime.decryptSecret(priorDerivedCipher), 'legacy-provider-secret', 'legacy Firebase-derived encrypted secrets must remain readable during key migration');

  // Planned dedicated-key rotation accepts a previous key for decryption only; new writes
  // use the active key, and the active-key detector can drive safe remote re-encryption.
  const oldDedicated = selectedEncryptionSecret;
  const rotatingCipher = runtime.encryptSecret('provider-secret-before-rotation');
  sandbox.process.env.SADA_ENCRYPTION_KEY_PREVIOUS = oldDedicated;
  selectedEncryptionSecret = 'rotated-dedicated-encryption-key-' .repeat(3);
  assert.equal(runtime.decryptSecret(rotatingCipher), 'provider-secret-before-rotation');
  assert.equal(runtime.secretEnvelopeUsesActiveKey(rotatingCipher), false);
  const migratedCipher = runtime.encryptSecret(runtime.decryptSecret(rotatingCipher));
  assert.equal(runtime.secretEnvelopeUsesActiveKey(migratedCipher), true);
  assert.equal(runtime.decryptSecret(migratedCipher), 'provider-secret-before-rotation');
  delete sandbox.process.env.SADA_ENCRYPTION_KEY_PREVIOUS;

  // SMM World v2 is documented as JSON POST; auto mode must select JSON for its official host.
  assert.equal(runtime.providerRequestFormat({ url: 'https://my.smmworld.org/api/v2', requestFormat: 'auto' }), 'json');
  assert.equal(runtime.providerRequestFormat({ url: 'https://smm1iraq.com/api/v2', requestFormat: 'auto' }), 'json');
  assert.equal(runtime.providerRequestFormat({ url: 'https://smm-1.com/api/v2', requestFormat: 'auto' }), 'json');
  requestLog.length = 0;
  mockResponse = { order: 12345 };
  mockFailure = null;
  const addResult = await runtime.providerRequest(plainProvider, { action: 'add', service: '77', link: 'https://example.com/profile', quantity: 100 });
  assert.equal(addResult.order, 12345);
  assert.equal(requestLog.length, 1, 'mutating ADD must be sent exactly once');
  assert.match(requestLog[0].options.headers['Content-Type'], /application\/json/i);
  const jsonBody = JSON.parse(requestLog[0].options.body);
  assert.equal(jsonBody.key, 'test-provider-api-key');
  assert.equal(jsonBody.action, 'add');
  assert.equal(jsonBody.service, '77');
  assert.equal(jsonBody.quantity, '100');

  // The additional Iraqi provider follows its documented v2 JSON contract too.
  requestLog.length = 0;
  mockResponse = [{ service: 71, name: 'Instagram Followers', type: 'Default', category: 'Instagram', rate: '0.90', min: '50', max: '10000' }];
  const servicesResult = await runtime.providerRequest({ id: 'smm1iraq', url: 'https://smm1iraq.com/api/v2', key: 'smm1-test-key', requestFormat: 'auto' }, { action: 'services' });
  assert.equal(Array.isArray(servicesResult), true);
  assert.match(requestLog[0].options.headers['Content-Type'], /application\/json/i);
  assert.deepEqual(JSON.parse(requestLog[0].options.body), { key: 'smm1-test-key', action: 'services' });
  requestLog.length = 0;
  mockResponse = { balance: '100.84292', currency: 'USD' };
  const iraqBalance = await runtime.providerRequest({ id: 'smm1iraq', url: 'https://smm1iraq.com/api/v2', key: 'smm1-test-key', requestFormat: 'auto' }, { action: 'balance' });
  assert.equal(iraqBalance.balance, '100.84292');
  assert.deepEqual(JSON.parse(requestLog[0].options.body), { key: 'smm1-test-key', action: 'balance' });

  // A second international-standard provider is also wired to its published JSON v2 endpoint.
  requestLog.length = 0;
  mockResponse = { order: 99123 };
  const globalAdd = await runtime.providerRequest({ id: 'smm-1', url: 'https://smm-1.com/api/v2', key: 'smm-1-test-key', requestFormat: 'auto' }, { action: 'add', service: '5', link: 'https://example.com/page', quantity: 250 });
  assert.equal(globalAdd.order, 99123);
  assert.match(requestLog[0].options.headers['Content-Type'], /application\/json/i);
  assert.deepEqual(JSON.parse(requestLog[0].options.body), { key: 'smm-1-test-key', action: 'add', service: '5', link: 'https://example.com/page', quantity: '250' });

  // Legacy admin buttons must dispatch to the final secure modal, never the retired form
  // that used to prefill credentials and mutate the browser-side provider cache.
  const legacyStart = html.indexOf('function modalAddSmmProvider(onDone, editProv){');
  const legacyEnd = html.indexOf('\nfunction loadAdminPage(){', legacyStart);
  assert.ok(legacyStart >= 0 && legacyEnd > legacyStart, 'legacy modal dispatcher must exist');
  const legacyModal = html.slice(legacyStart, legacyEnd);
  assert.ok(legacyModal.includes('window.modalAddSmmProvider'));
  assert.ok(!legacyModal.includes('editProv?.key'));
  assert.ok(!legacyModal.includes('CFG.smm.providers.push'));

  // Standard panels retain form-encoded compatibility in auto mode.
  requestLog.length = 0;
  mockResponse = { balance: '12.5', currency: 'USD' };
  await runtime.providerRequest({ id: 'classic', url: 'https://panel.example/api/v2', key: 'classic-key', requestFormat: 'auto' }, { action: 'balance' });
  assert.match(requestLog[0].options.headers['Content-Type'], /application\/x-www-form-urlencoded/i);
  assert.match(requestLog[0].options.body, /key=classic-key/);

  // Explicit JSON mode is available for a provider with a non-standard hostname.
  requestLog.length = 0;
  await runtime.providerRequest({ id: 'custom-json', url: 'https://api.example.net/v2', key: 'json-key', requestFormat: 'json' }, { action: 'services' });
  assert.match(requestLog[0].options.headers['Content-Type'], /application\/json/i);

  // A provider may return an error in HTTP 200 JSON; it must not be treated as success.
  requestLog.length = 0;
  mockResponse = { error: 'Not enough funds' };
  await assert.rejects(() => runtime.providerRequest({ url: 'https://my.smmworld.org/api/v2', key: 'k', requestFormat: 'json' }, { action: 'balance' }), /Not enough funds/);
  mockResponse = { error: 'Invalid API key test-provider-api-key' };
  await assert.rejects(async () => {
    try { await runtime.providerRequest(plainProvider, { action: 'balance' }); }
    catch (error) { assert.ok(!String(error.message).includes('test-provider-api-key'), 'provider error must not disclose credentials'); throw error; }
  });

  // A timeout on a state-changing provider action is ambiguous and must never be retried.
  requestLog.length = 0;
  mockFailure = Object.assign(new Error('simulated upstream timeout'), { name: 'AbortError' });
  await assert.rejects(() => runtime.providerRequest({ url: 'https://my.smmworld.org/api/v2', key: 'k', requestFormat: 'json' }, { action: 'add', service: '77', link: 'https://example.com', quantity: 100 }));
  assert.equal(requestLog.length, 1, 'ambiguous ADD timeout must not be retried');

  // Browser source must not retrieve provider secret nodes or receive a key from legacy endpoint.
  assert.ok(!html.includes("DB.ref('config/smmProviderSecrets')"));
  assert.ok(!html.includes('DB.ref("config/smmProviderSecrets")'));
  assert.ok(!server.includes("return json(res,200,{ok:true,providerId:pid,key:String(prov.key)})"));
  assert.ok(server.includes("keyEncrypted:encryptSecret(key)"));
  assert.ok(server.includes("writeProviderRuntimeState({activeProvider:active"));

  console.log('PASS: provider API keys are encrypted in local runtime snapshots and can be decrypted only server-side.');
  console.log('PASS: SMM World, SMM1 Iraq and SMM-1.com use their documented JSON POST contract; conventional SMM panels preserve form encoding.');
  console.log('PASS: legacy provider buttons dispatch only to the secure server-backed modal.');
  console.log('PASS: legacy Firebase-derived and previous dedicated-key secrets remain readable during staged key rotation; HTTP provider transport and key disclosure are rejected.');
  console.log('PASS: HTTP 200 provider error objects are rejected and ambiguous ADD timeouts are never retried.');
  console.log('PASS: the browser no longer reads provider secret nodes or receives raw API keys from the secret endpoint.');
})().catch(error => { console.error(error); process.exitCode = 1; });

})();


// Integrated provider security regression: provider-network-security-regression.js
(function(){
'use strict';
const assert = require('node:assert/strict');
const { isPrivateAddress, validateProviderUrl } = require('../provider-network-security');

(async () => {
  assert.equal(isPrivateAddress('127.0.0.1'), true);
  assert.equal(isPrivateAddress('10.0.0.8'), true);
  assert.equal(isPrivateAddress('169.254.169.254'), true);
  assert.equal(isPrivateAddress('::1'), true);
  assert.equal(isPrivateAddress('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateAddress('8.8.8.8'), false);
  await assert.rejects(
    () => validateProviderUrl('http://panel.example/api/v2', { env: { NODE_ENV: 'production' }, lookup: async () => [{ address: '93.184.216.34', family: 4 }] }),
    /HTTPS/,
    'production provider requests must not send API keys over clear-text HTTP'
  );
  const validated = await validateProviderUrl('https://panel.example/api/v2', { env: { NODE_ENV: 'production' }, lookup: async () => [{ address: '93.184.216.34', family: 4 }] });
  assert.equal(validated.hostname, 'panel.example');
  assert.equal(validated.__sadaResolvedAddresses[0].address, '93.184.216.34');
  await assert.rejects(
    () => validateProviderUrl('https://metadata.google.internal/latest/meta-data', { env: { NODE_ENV: 'production' }, lookup: async () => [{ address: '169.254.169.254', family: 4 }] }),
    /غير مسموح|داخلي|خاص|محجوز/,
    'SSRF checks must reject cloud metadata ranges'
  );
  console.log('PASS: provider network validation rejects HTTP, private IPs and metadata targets while pinning validated public DNS.');
})().catch(error => { console.error(error); process.exitCode = 1; });

})();
