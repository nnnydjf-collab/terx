'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
let match;
let checked = 0;
let skipped = 0;
const errors = [];

while ((match = scriptPattern.exec(html))) {
  const attributes = match[1] || '';
  const type = (attributes.match(/\btype\s*=\s*["']?([^\s"'>]+)/i) || [])[1] || '';
  if (/\bsrc\s*=/.test(attributes) || (type && !/(?:java|ecma)script|module/i.test(type))) {
    skipped++;
    continue;
  }
  const source = match[2];
  if (!source.trim()) continue;
  checked++;
  try {
    new vm.Script(source, { filename: `index-inline-${checked}.js` });
  } catch (error) {
    errors.push({ script: checked, message: error.message });
  }
}

assert.equal(errors.length, 0, JSON.stringify(errors, null, 2));
assert.ok(checked > 0, 'expected to find inline JavaScript in index.html');
console.log(`PASS inline JavaScript syntax: ${checked} script blocks parsed (${skipped} external/non-JavaScript blocks skipped).`);
