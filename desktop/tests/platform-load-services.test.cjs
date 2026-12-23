'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('platform defers optional services until requested and forwards each call', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
  const before = src.split('app.enableSandbox();')[0];
  const expected = {
    createOffice: ['office', 'createOffice'],
    loadOfficeModel: ['office', 'loadOfficeModel'],
    createSolioBooks: ['solio-books', 'createSolioBooks'],
    createSnsHealth: ['sns-health', 'createSnsHealth'],
    createRsiHealth: ['rsi-health', 'createRsiHealth'],
    rsiSameLoginCall: ['rsi-health', 'sameLoginCall'],
  };
  const loads = [], calls = [], services = {};
  for (const [mod, method] of Object.values(expected)) {
    const entry = services['./' + mod + '.cjs'] ||= {};
    entry[method] = (...args) => { calls.push([mod, method, ...args]); return args[0]; };
  }
  const context = { require(id) {
    if (services[id]) loads.push(id);
    return services[id] || {};
  } };
  const api = vm.runInNewContext(before + '\n({' + Object.keys(expected).join(',') + '})', context);
  assert.deepEqual(loads, []);
  for (const [name, [mod, method]] of Object.entries(expected)) {
    for (const value of [{}, Promise.resolve(1)]) {
      const cb = () => {};
      assert.equal(api[name](value, cb), value);
      assert.deepEqual(loads.splice(0), ['./' + mod + '.cjs']);
      assert.deepEqual(calls.splice(0), [[mod, method, value, cb]]);
    }
  }
});
