const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const server=fs.readFileSync('server.js','utf8');
const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));
assert.doesNotMatch(html,/body\>\*\:not\(#sada-preboot-splash\)\{visibility:hidden!important;pointer-events:none!important\}/,'boot pending must not hide the public site');
assert.match(html,/animation:sada-preboot-autorelease \.45s ease 5s forwards/,'CSS must dismiss the splash even when JavaScript stalls');
assert.match(html,/@keyframes sada-preboot-autorelease\{to\{opacity:0;visibility:hidden;pointer-events:none\}\}/,'CSS-only boot recovery must make the splash non-blocking');
assert.match(html,/body:not\(\.app-active\) #sada-quick-fab\{display:none!important/);
assert.match(html,/body\.app-active #sada-quick-fab\{display:flex!important/);
assert.match(html,/<button id=\"sada-quick-fab\" type=\"button\"/);
assert.doesNotMatch(html,/<button id=\"wa-float\"/);
assert.doesNotMatch(html,/<button id=\"wa-float\"[^>]*onclick=\"toggleSadaQuickMenu\(\)\"/);
assert.match(html,/setTimeout\(release,8000\)/);
assert.match(html,/async function checkSavedAuth\(forceRetry=false\)/);
assert.match(html,/const attempts=forceRetry\?3:\(hasRememberedSession\?3:1\)/);
assert.match(html,/showSessionRecoveryScreen\(/);
assert.doesNotMatch(html,/window\.checkSavedAuth=async function\(\)/);
assert.match(html,/window\.checkSavedAuth=window\.checkSavedAuth\|\|checkSavedAuth/);
assert.match(html,/await waitForSavedSession66\(\)/);
const sessionRestoreSource=html.slice(html.indexOf('async function checkSavedAuth(forceRetry=false)'),html.indexOf('\n\nfunction logout()',html.indexOf('async function checkSavedAuth(forceRetry=false)')));
assert.match(sessionRestoreSource,/sessionFetch\('\/api\/session'/);
assert.match(sessionRestoreSource,/credentials:'include'/);
assert.doesNotMatch(sessionRestoreSource,/if\(!saved\)return/);
assert.doesNotMatch(html,/if\(saved&&token\)\{CU=savedUser;BAL=Number\(savedUser\?\.bal\|\|0\);window\.__SADA_ENTRY_SOURCE='restore';launchApp\(\);return;\}/);
assert.match(server,/ORDER_MONITOR_STATUS_INDEX_MISSING=false/);
assert.match(server,/Always perform the key-window read first/);
assert.match(server,/if\(isMissingFirebaseIndexError\(error\)\)/);
assert.match(server,/BUNDLED_ADMIN_AUTH\?\.passwordHash/);
assert.match(server,/sessionSigningKeyStable:\['environment','firebase-service-credential','firebase-database-secret','admin-password-hash-env','sada-encryption-key','bundled-admin-auth-hash'\]\.includes\(SESSION_SECRET_SOURCE\)/);
assert.equal(pkg.buildId,fs.readFileSync('BUILD_ID.txt','utf8').trim());
const currentBuildId=fs.readFileSync('BUILD_ID.txt','utf8').trim();
assert.ok(currentBuildId.includes('R21.48-PUBLIC-CAPTCHA-SESSION-RESTORE-FIX-AR-'));
assert.match(server,/const ledgerRaw=readJSON\('balance_ledger\.json',\[\]\)/);
assert.match(server,/balanceDepositMonthCount:depositMonth\.length/);
assert.match(server,/adminBalanceChargeUsd:sumUsd\(chargeRows\)/);
assert.match(server,/function statsTimestampMs\(value\)/);
assert.match(server,/function statsRowAfterReset\(row,resetAt\)/);
assert.doesNotMatch(html,/SADA-4\.0-R21\.35-ORIGINAL-BOOT-RECOVERY-20261127/);
assert.ok((html.match(new RegExp(currentBuildId.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'))||[]).length>=10,'All inline build gates must use the current release ID');
console.log('PASS: authenticated route remains gated until server session verification; transient failures preserve credentials and expose retry; stable session signing fallback prevents logout loops across deployments.');
// R21.36 Modification 2 regression guards retained in R21.37: fast verified catalog, API clarity,
// quick-action menu and checkpoint-only statistics reset.
assert.match(server,/function getVerifiedLocalCatalogFastCache\(\)/);
assert.match(server,/function startCatalogRefreshInBackground\(\)/);
assert.match(server,/catalogSeed\?\.fastCache===true/);
assert.match(server,/firebaseWriteJson\('settings\/statsResetAt'/);
assert.match(server,/preservedOriginalRecords:true/);
assert.match(server,/function statsTimestampMs\(value\)/);
assert.match(server,/function statsRowAfterReset\(row,resetAt\)/);
assert.match(server,/asiacellRechargeCount:aslRows\.length/);
assert.match(html,/function docs\(\)[\s\S]*?X-API-Key: YOUR_API_KEY/);
assert.match(html,/function toggleSadaQuickMenu|window\.toggleSadaQuickMenu=function/);
assert.match(html,/https:\/\/youtube\.com\/channel\/UCV6kBIpbe72BP0EZwDu1wEQ/);
assert.match(html,/https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.sadairaq\.app/);
assert.match(html,/حذف جميع الإحصائيات/);
assert.match(html,/سجلات الشحن أو المعاملات المالية/);
console.log('PASS: R21.36 Modification 2 guards retained: Firebase-verified catalog cache, API help, quick menu links, and non-destructive Firebase stats checkpoint.');


// R21.41 performance, reporting and presentation guards.
assert.match(html,/function handleSession\(d, fallbackName=''\)\{[\s\S]*?Promise\.resolve\(\)\.then\(\(\)=>window\.syncSadaFirebaseAuth\?\.\(\)\)/);
assert.doesNotMatch(html,/async function handleSession\(d, fallbackName=''\)\{[\s\S]{0,300}await Promise\.resolve\(window\.syncSadaFirebaseAuth/);
assert.match(server,/const forceFresh=\['\.js','.css','.json','.webmanifest'\]\.includes\(ext\)/);
assert.match(server,/const htmlRevalidate=ext==='\.html'/);
assert.match(server,/if\(!forceFresh&&inm/);
const dashboardSource=server.slice(server.indexOf("if(p==='/api/admin/dashboard'&&req.method==='GET')"),server.indexOf("if(p==='/api/admin/stats/reset' && req.method==='POST')"));
assert.match(dashboardSource,/Promise\.allSettled\(/);
assert.match(dashboardSource,/firebaseGetJson\('orders',12000\)/);
assert.match(dashboardSource,/ordersApproximate:!ordersReadOk/);
assert.match(dashboardSource,/firebaseReadStatus/);
assert.match(dashboardSource,/firebasePartial:anyFirebaseReadFailed/);
assert.match(dashboardSource,/limitToLast:300/);
const statsResetSource=server.slice(server.indexOf("if(p==='/api/admin/stats/reset' && req.method==='POST')"),server.indexOf("if(p==='/api/admin/balance-adjust' && req.method==='POST')"));
assert.match(statsResetSource,/firebaseWriteJson\('settings\/statsResetAt'/);
assert.match(statsResetSource,/preservedOriginalRecords:true/);
assert.doesNotMatch(statsResetSource,/delete|unlink|clearAllAppData/i);
assert.match(html,/لن تُحذف أو تتغير أي طلبات أصلية أو أرصدة مستخدمين أو سجلات شحن/);
assert.match(server,/ordersMonth:monthMetrics\.orders/);
assert.match(server,/costMonthUsd:monthMetrics\.providerCostUsd/);
assert.match(server,/profitMonthUsd:monthMetrics\.profitUsd/);
assert.match(server,/profitMarginWeekPct:weekMetrics\.profitMarginPct/);
assert.match(server,/profitMarginMonthPct:monthMetrics\.profitMarginPct/);
assert.match(html,/هامش ربح الأسبوع/);
assert.match(html,/هامش ربح الشهر/);
assert.doesNotMatch(html,/أعلى ربح خدمة/);
assert.match(html,/Noto\+Sans\+Arabic/);
assert.match(html,/#pg-orders[\s\S]{0,500}Noto Sans Arabic/);
assert.match(html,/#sada-quick-panel\{width:min\(470px,100%\)!important;height:auto!important;max-height:none!important;min-height:0!important;overflow:hidden!important/);
assert.match(html,/sada-wallet-chip-label/);
assert.match(html,/id="tb-bal-val"/);
assert.match(html,/رصيدك/);
assert.match(html,/requestIdleCallback\(runBootJobs/);
assert.match(html,/__SADA_BOOT_JOBS_SESSION__/);
assert.doesNotMatch(html,/mo\.observe\(document\.body,\{childList:true,subtree:true\}\)\}\s*window\.__SADA_V1551_DIAGNOSTIC__/);
assert.doesNotMatch(html,/observe\(document\.body,\{childList:true,subtree:true\}\)\}\s*window\.__SADA_V1552_DIAGNOSTIC__/);
assert.match(html,/الطلبات، المبيعات والتكاليف وصافي ربح الموقع وإحصائيات الشحن/);
console.log('R21.45_SESSION_RESTORE_REGRESSION_PASS: non-blocking authentication sync, parallel admin metrics, HTML ETag revalidation, non-destructive analytics reset, site monthly KPIs, Arabic typography, wallet chip and fixed quick menu.');


// Runtime-check analytics checkpoint semantics against synthetic orders and ledger entries.
{
 const vmStats=require('node:vm'),statsSource=fs.readFileSync('server.js','utf8');
 const extractStats=(start,end)=>{const a=statsSource.indexOf(start);if(a<0)throw new Error('Missing '+start);const b=statsSource.indexOf(end,a);if(b<0)throw new Error('Missing end '+end);return statsSource.slice(a,b)};
 const statsCode=[extractStats('function statsTimestampMs(value){','function statsRowAfterReset(row,resetAt){'),extractStats('function statsRowAfterReset(row,resetAt){','function statsRangeIncludes(row,range,now=new Date()){'),extractStats('function statsRangeIncludes(row,range,now=new Date()){','function statsSnapshot(range='),extractStats("function statsSnapshot(range='all',ordersOverride=null,resetOverride=undefined){",'function stableOrderCountIdentity')].join('\n');
 const resetAt='2026-11-26T12:00:00.000Z',fixedNow=new Date('2026-11-27T12:00:00.000Z');
 const FixedDate=class extends Date{constructor(...args){super(...(args.length?args:[fixedNow]))}static now(){return fixedNow.getTime()}};
 const ordersStats=[{id:'old',createdAt:'2026-11-25T12:00:00.000Z',status:'completed',chargeUsd:10,providerCostUsd:4,serviceName:'قديم'},{id:'new',createdAt:'2026-11-27T08:00:00.000Z',status:'completed',chargeUsd:2,providerCostUsd:1,serviceName:'جديد'}];
 const ledgerStats=[{id:'old-deposit',type:'deposit',amountUSD:50,createdAt:'2026-11-25T12:00:00.000Z'},{id:'asl-deposit',type:'deposit',source:'asiacell-auto',amountUSD:5,createdAt:'2026-11-27T07:00:00.000Z'},{id:'admin-charge',type:'charge',amountUSD:3,createdAt:'2026-11-27T08:00:00.000Z'},{id:'admin-deduct',type:'deduct',amountUSD:1,createdAt:fixedNow.getTime()}];
 const ctx={Date:FixedDate,Intl,Math,Number,String,Object,Array,Map,Set,JSON,orders:ordersStats,ledger:ledgerStats,readJSON:(name,fallback)=>name==='balance_ledger.json'?ledgerStats:name==='stats_state.json'?{resetAt}:fallback,baghdadDateKey(value){const d=value instanceof FixedDate?value:new FixedDate(value||0),parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Baghdad',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d),m={};for(const p of parts)m[p.type]=p.value;return `${m.year}-${m.month}-${m.day}`},baghdadWeekStartKey(date){const key=ctx.baghdadDateKey(date),[y,m,d]=key.split('-').map(Number),dt=new Date(Date.UTC(y,m-1,d)),days=(dt.getUTCDay()+6)%7;dt.setUTCDate(dt.getUTCDate()-days);return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth()+1).padStart(2,'0')}-${String(dt.getUTCDate()).padStart(2,'0')}`},normalizeProviderStatus:v=>String(v||'pending').toLowerCase(),FIXED_RATE:1250,nowISO:()=>fixedNow.toISOString()};
 vmStats.runInNewContext(statsCode+';this.snapshot=statsSnapshot("all",orders,"'+resetAt+'");',ctx);
 assert.equal(ctx.snapshot.counts.total,1);assert.equal(ctx.snapshot.profitUsd,1);assert.equal(ctx.snapshot.balanceDepositCount,1);assert.equal(ctx.snapshot.balanceDepositUsd,5);assert.equal(ctx.snapshot.adminBalanceChargeUsd,3);assert.equal(ctx.snapshot.adminBalanceDeductUsd,1);assert.equal(ctx.snapshot.asiacellRechargeCount,1);assert.equal(ledgerStats.length,4);assert.equal(ordersStats.length,2);assert.equal(ctx.statsTimestampMs(1764244800000),1764244800000);assert.equal(ctx.statsTimestampMs(1764244800),1764244800000);
 console.log('R21.45_ANALYTICS_CHECKPOINT_PASS: reset filters only derived reports, includes balance activity, parses ISO/seconds/milliseconds and preserves source orders/ledger.');
}


// R21.65 boot visibility recovery: never leave both login and authenticated app hidden.
const bootGuardMatch=html.match(/<script id="sada-r2165-boot-visibility-guard">([\s\S]*?)<\/script>/);
assert.ok(bootGuardMatch,'R21.65 final boot visibility guard exists');
assert.match(html,/try\{updateUI\(\)\}catch\(error\)/,'updateUI failure is isolated from first paint');
assert.match(html,/try\{buildPms\(\)\}catch\(error\)/,'payment-method failure is isolated from first paint');
assert.match(html,/setTimeout\(revealApp,900\)/,'authenticated shell has a timed first-paint release');
assert.match(html,/sada:initial-splash-released/,'splash release triggers surface recovery');
assert.match(html,/Promise\.resolve\(\)\.then\(\(\)=>checkSavedAuth\(\)\)\.catch/,'session restore rejection is handled');
{
 const vmBoot=require('node:vm');
 const makeClassList=()=>{const values=new Set();return{add:(...xs)=>xs.forEach(x=>values.add(x)),remove:(...xs)=>xs.forEach(x=>values.delete(x)),contains:x=>values.has(x)}};
 const makeStyle=()=>({values:{},setProperty(k,v){this.values[k]=String(v)},removeProperty(k){delete this.values[k]}});
 const node=()=>({classList:makeClassList(),style:makeStyle(),attributes:{},dataset:{},setAttribute(k,v){this.attributes[k]=String(v)},removeAttribute(k){delete this.attributes[k]},querySelector(){return null},querySelectorAll(){return[]},remove(){this.removed=true}});
 const app=node(),auth=node(),order=node(),admin=node(),home=node(),root=node(),body=node();
 app.querySelectorAll=selector=>selector==='.pg'?[home,order,admin]:[];
 app.querySelector=selector=>selector==='.pg'?home:null;
 const nodes={'app':app,'auth-page':auth,'pg-order':order,'pg-admin':admin,'pg-home':home,'sada-preboot-splash':node()};
 const raf=[],timers=[],listeners={};
 const windowMock={CU:{u:'test-user',role:'user'},addEventListener:(name,fn)=>{listeners[name]=fn},dispatchEvent:()=>true};
 windowMock.launchApp=function(){app.classList.add('on','sada-r2140-startup-hidden');auth.style.setProperty('display','none','important');auth.setAttribute('aria-hidden','true');throw new Error('simulated optional boot failure')};
 const documentMock={body,documentElement:root,getElementById:id=>nodes[id]||null,addEventListener:()=>{}};
 vmBoot.runInNewContext(bootGuardMatch[1],{window:windowMock,document:documentMock,CU:windowMock.CU,requestAnimationFrame:fn=>raf.push(fn),setTimeout:(fn,delay)=>{timers.push({fn,delay});return timers.length},console:{error:()=>{}},String,Boolean});
 windowMock.launchApp();
 while(raf.length){const fn=raf.shift();fn()}
 for(const timer of timers.filter(t=>t.delay===240))timer.fn();
 assert.equal(app.classList.contains('on'),true,'authenticated app shell remains enabled after a launch exception');
 assert.equal(app.classList.contains('sada-r2140-startup-hidden'),false,'authenticated app is visibly released after a launch exception');
 assert.equal(order.classList.contains('on'),true,'customer is returned to the order page after a launch exception');
 assert.equal(auth.attributes['aria-hidden'],'true','login remains hidden for a verified authenticated session');
 assert.equal(body.classList.contains('app-active'),true,'authenticated body state is restored');
 assert.match(windowMock.__SADA_BOOT_LAST_ERROR,/simulated optional boot failure/);
}
{
 const vmBoot=require('node:vm');
 const makeClassList2=()=>{const values=new Set();return{add:(...xs)=>xs.forEach(x=>values.add(x)),remove:(...xs)=>xs.forEach(x=>values.delete(x)),contains:x=>values.has(x)}};
 const makeStyle2=()=>({values:{},setProperty(k,v){this.values[k]=String(v)},removeProperty(k){delete this.values[k]}});
 const node2=()=>({classList:makeClassList2(),style:makeStyle2(),attributes:{},dataset:{},setAttribute(k,v){this.attributes[k]=String(v)},removeAttribute(k){delete this.attributes[k]},querySelector(){return null},querySelectorAll(){return[]},remove(){this.removed=true}});
 const app=node2(),auth=node2(),root=node2(),body=node2(),nodes={'app':app,'auth-page':auth,'sada-preboot-splash':node2()};
 auth.setAttribute('aria-hidden','true');auth.style.setProperty('display','none','important');
 const windowMock={addEventListener:()=>{},dispatchEvent:()=>true};
 const documentMock={body,documentElement:root,getElementById:id=>nodes[id]||null,addEventListener:()=>{}};
 const timers=[];
 vmBoot.runInNewContext(bootGuardMatch[1],{window:windowMock,document:documentMock,requestAnimationFrame:fn=>fn(),setTimeout:(fn,delay)=>{timers.push({fn,delay});return timers.length},console:{error:()=>{}},String,Boolean});
 windowMock.__SADA_RECOVER_BOOT_VIEW('test-login-fallback');
 assert.equal(auth.style.values.display,'flex','public login is restored when no authenticated app was opened');
 assert.equal(auth.attributes['aria-hidden'],undefined,'public login is not left aria-hidden');
}
console.log('R21.65_BOOT_VISIBILITY_RECOVERY_PASS: launch exceptions cannot keep both app and login hidden; public login is restored when no authenticated app is active.');


// R21.67: first paint is bounded and session-network recovery does not cover the site.
{
 const fastHtml=fs.readFileSync('index.html','utf8');
 const fastPkg=JSON.parse(fs.readFileSync('package.json','utf8'));
 const fastCfg=JSON.parse(fs.readFileSync('config.json','utf8'));
 const fastAddon=fs.readFileSync('api-addon.js','utf8');
 const fastServer=fs.readFileSync('server.js','utf8');
 const fastBuild='SADA-4.0-R21.48-PUBLIC-CAPTCHA-SESSION-RESTORE-FIX-AR-20261129-R21.69-CSS-FIRST-PAINT-RECOVERY-AR-20261203';
 assert.equal(fastPkg.buildId,fastBuild);
 assert.equal(fastCfg.buildId,fastBuild);
 assert.ok(fastAddon.includes(fastBuild));
 assert.ok(fastServer.includes("const BUILD_ID = '"+fastBuild+"'"));
 assert.ok(fastHtml.includes('<meta name="sada-build-id" content="'+fastBuild+'">'));
 const waitMatch=fastHtml.match(/async function waitForSavedSession66\(\)\{([\s\S]*?)\n \}/);
 assert.ok(waitMatch,'R21.67 fast session wait function exists');
 assert.match(waitMatch[1],/FIRST_PAINT_SESSION_WAIT_MS=1400/);
 assert.match(waitMatch[1],/Promise\.race/);
 assert.doesNotMatch(waitMatch[1],/22000|22_000/);
 const recoveryStart=fastHtml.indexOf('function showSessionRecoveryScreen(');
 const recoveryEnd=fastHtml.indexOf('async function checkSavedAuth(',recoveryStart);
 assert.ok(recoveryStart>=0&&recoveryEnd>recoveryStart,'session recovery UI function exists');
 const recoveryBlock=fastHtml.slice(recoveryStart,recoveryEnd);
 assert.match(recoveryBlock,/overlay\.setAttribute\('role','status'\)/,'session notice is announced as status');
 assert.doesNotMatch(recoveryBlock,/aria-modal/,'session notice is not a modal blocker');
 assert.match(recoveryBlock,/pointer-events:none/,'session notice backdrop does not intercept page interaction');
 assert.match(fastHtml,/overlay\.className='sada1666-overlay';overlay\.id='sada1666-welcome';overlay\.setAttribute\('role','dialog'\);overlay\.setAttribute\('aria-modal','true'\)/,'welcome dialog semantics are preserved');
 assert.match(fastHtml,/overlay\.id='sada-real-profit-modal';overlay\.className='sada-real-profit-overlay';overlay\.setAttribute\('role','dialog'\);overlay\.setAttribute\('aria-modal','true'\)/,'profit modal semantics are preserved');
 assert.match(fastHtml,/detail:\{build:'R21\.69'\}/);
 console.log('R21.67_RECOVERY_AUDIT_PASS: first-paint session wait capped at 1.4s; session recovery notice is non-blocking; unrelated dialogs retain modal semantics; release markers match.');
}


// R21.68/R21.69: external icon CSS is non-blocking and CSS can release the splash if JS stalls.
{
 const html=fs.readFileSync('index.html','utf8');
 assert.match(html,/<link rel="preload" as="style" href="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome\/6\.5\.0\/css\/all\.min\.css" onload=/,'Font Awesome CSS is loaded asynchronously');
 assert.match(html,/<noscript><link rel="stylesheet" href="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome\/6\.5\.0\/css\/all\.min\.css"><\/noscript>/,'no-script fallback remains');
 assert.doesNotMatch(html,/<link rel="stylesheet" href="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/font-awesome\/6\.5\.0\/css\/all\.min\.css">(?!<\/noscript>)/,'no render-blocking Font Awesome stylesheet remains');
 assert.match(html,/window\.__SADA_BOOT_WATCHDOG=setTimeout\(release,8000\)/,'early boot rescue is bounded to eight seconds');
 assert.doesNotMatch(html,/window\.__SADA_BOOT_WATCHDOG=setTimeout\(release,24000\)/,'old 24-second rescue is removed');
 console.log('R21.69_FIRST_PAINT_RESILIENCE_PASS: public site is never hidden; CSS auto-releases the splash after 5s; JavaScript watchdog remains as a secondary guard.');
}
