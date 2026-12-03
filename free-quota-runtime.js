'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const start = server.indexOf('async function reserveAdminFreeServiceUsage(username,serviceKey,limit,limitHours,localId,userPath){');
const end = server.indexOf('\nasync function finalizeAdminFreeServiceUsage', start);
assert.notEqual(start, -1, 'reserveAdminFreeServiceUsage missing');
assert.notEqual(end, -1, 'reserveAdminFreeServiceUsage end marker missing');
const reserveSource = server.slice(start, end).trim();

async function main() {
  const baseNow = Date.parse('2026-11-21T12:00:00.000Z');
  let fakeNow = baseNow;
  const RealDate = global.Date;
  class FrozenDate extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fakeNow])); }
    static now() { return fakeNow; }
  }

  let firebaseUser = { sadaAdminFreeServiceUsage: {} };
  const fakeFirebaseTransaction = async (_path, callback) => {
    const outcome = callback(firebaseUser);
    if (outcome.write) firebaseUser = outcome.value;
    return { result: outcome.result };
  };
  const mirror = () => {};
  const nowISO = () => new Date().toISOString();
  const makeReserve = new Function(
    'firebaseTransaction', 'mirrorAdminFreeServiceUsage', 'nowISO',
    'ADMIN_FREE_SERVICES_DEFAULT_LIMIT', 'ADMIN_FREE_SERVICES_DEFAULT_HOURS',
    'ADMIN_FREE_SERVICES_GLOBAL_USAGE_KEY',
    reserveSource + '; return reserveAdminFreeServiceUsage;'
  );

  global.Date = FrozenDate;
  try {
    const reserve = makeReserve(fakeFirebaseTransaction, mirror, nowISO, 2, 24, 'admin-free-services-global-v1');
    const first = await reserve('tester', 'service-instagram', 100, 1, 'req-1', 'users/tester');
    fakeNow += 60 * 60 * 1000;
    const second = await reserve('tester', 'service-sada-offers', 1, 0.25, 'req-2', 'users/tester');
    const blocked = await reserve('tester', 'service-another-platform', 100, 1, 'req-3', 'users/tester');

    assert.equal(first.ok, true, 'first free order should reserve one global slot');
    assert.equal(second.ok, true, 'second free order for a different service must use the same account quota');
    assert.equal(blocked.ok, false, 'third free order in 24 hours must be blocked');
    assert.equal(blocked.limit, 2);
    assert.equal(blocked.used, 2);
    assert.ok(blocked.nextAllowedAt, 'blocked response should include the next unlock time');
    assert.ok(blocked.retryAfterSeconds > 0, 'blocked response should include a countdown duration');

    // The oldest request becomes eligible again once it leaves the rolling 24-hour window.
    fakeNow = baseNow + 24 * 60 * 60 * 1000 + 1000;
    const reopened = await reserve('tester', 'service-another-platform', 1, 1, 'req-3', 'users/tester');
    assert.equal(reopened.ok, true, 'one slot should reopen when the oldest use exits the 24-hour window');
    assert.equal(reopened.remaining, 0, 'the reopened slot is consumed by the new request');
    console.log('PASS shared free-service quota runtime: two different service IDs share the account cap; third request blocks; one slot reopens after 24 hours from the oldest use.');
  } finally {
    global.Date = RealDate;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
