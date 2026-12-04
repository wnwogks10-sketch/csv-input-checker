'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {parseCSV} = require('../vendor/csv-review.js');
const {validate, normalizeRules, isDate} = require('../validator.js');
const sample = require('../sample.js');
const config = (rule, extra = {}) => ({version: 1, columns: [{name: 'v', type: 'text', ...rule}], ...extra});
const check = (value, rule, extra) => validate(parseCSV('v\n"' + value.replace(/"/g, '""') + '"\n'), config(rule, extra));

test('synthetic sample reconciles six rows, four failed rows and eight issues', () => {
  const r = validate(parseCSV(sample.csv), sample.rules);
  assert.deepEqual(r.summary, {rows: 6, checkedRows: 6, passedRows: 2, failedRows: 4, issues: 8});
  assert.equal(r.state, 'checked');
  assert.equal(r.issues.filter(x => x.code === 'duplicate').length, 2);
  assert.equal(r.summary.checkedRows, r.summary.passedRows + r.summary.failedRows);
});
test('missing configured columns stop row checks, even when values are optional', () => {
  const r = validate(parseCSV('id\n1'), config({}));
  assert.equal(r.state, 'schema_error'); assert.equal(r.summary.checkedRows, 0); assert.equal(r.summary.passedRows, 0); assert.equal(r.issues[0].code, 'missing_column');
});
test('extra columns are allowed by default and can block checking', () => {
  const table = parseCSV('v,extra\n1,x');
  assert.equal(validate(table, config({required: true})).state, 'checked');
  const r = validate(table, config({required: true}, {allowExtraColumns: false}));
  assert.equal(r.state, 'schema_error'); assert.equal(r.issues[0].code, 'extra_column');
});
test('schema-only checks do not claim data rows passed', () => {
  const r = check('anything', {}); assert.equal(r.state, 'schema_only'); assert.equal(r.summary.checkedRows, 0); assert.equal(r.summary.passedRows, 0);
});
test('required blanks and optional blanks are handled separately', () => {
  assert.equal(check(' ', {required: true}).issues[0].code, 'required');
  assert.equal(check(' ', {type: 'integer'}).summary.passedRows, 1);
});
test('integer types reject decimals, separators and exponential notation', () => {
  for (const value of ['1.0', '1,000', '1e2', '.1', 'two', '1'.repeat(101)]) assert.equal(check(value, {type: 'integer'}).issues[0].code, 'type');
  for (const value of ['001', '+1', '0']) assert.equal(check(value, {type: 'integer'}).summary.passedRows, 1);
});
test('plain decimals compare exact values beyond Number precision', () => {
  assert.equal(check('9007199254740993', {type: 'integer', min: '9007199254740994'}).issues[0].code, 'min');
  assert.equal(check('0.10000000000000000001', {type: 'number', max: '0.1'}).issues[0].code, 'max');
  assert.equal(check('.50', {type: 'number', min: '0.5', max: '0.50'}).summary.passedRows, 1);
  assert.equal(check('-2.01', {type: 'number', min: '-2'}).issues[0].code, 'min');
});
test('numeric values are original CSV strings, not spreadsheet-safe output', () => {
  const r = validate(parseCSV('v\n-0.5'), config({type: 'number', min: '-1'}));
  assert.equal(r.summary.passedRows, 1);
});
test('calendar validation handles leap years and rejects rollover dates', () => {
  for (const value of ['2000-02-29', '2024-02-29', '0001-01-01']) assert.equal(isDate(value), true);
  for (const value of ['1900-02-29', '2026-02-29', '2026-02-30', '2026-04-31', '2026-13-01', '0000-01-01', '2026-1-01']) assert.equal(isDate(value), false);
});
test('date bounds use strict real dates', () => {
  assert.equal(check('2026-12-04', {type: 'date', min: '2026-12-01', max: '2026-12-04'}).summary.passedRows, 1);
  assert.equal(check('2026-12-05', {type: 'date', max: '2026-12-04'}).issues[0].code, 'max');
});
test('allowlists are case-sensitive strings and optional blanks are skipped', () => {
  assert.equal(check('a', {allowed: ['A']}).issues[0].code, 'allowed');
  assert.equal(check('01', {type: 'integer', allowed: ['1']}).issues[0].code, 'allowed');
  assert.equal(check('', {allowed: ['A']}).summary.passedRows, 1);
});
test('trimming is configurable and original bad values are retained', () => {
  assert.equal(check(' 2 ', {type: 'integer'}).summary.passedRows, 1);
  const r = check(' 2 ', {type: 'integer'}, {trim: false}); assert.equal(r.issues[0].value, ' 2 ');
});
test('all repeated nonblank keys are flagged; blank keys are skipped', () => {
  const table = parseCSV('v\n1\n1\n""'); const r = validate(table, config({}, {uniqueBy: ['v']}));
  assert.equal(r.summary.failedRows, 2); assert.equal(r.summary.passedRows, 1);
});
test('composite keys do not collide by delimiter concatenation', () => {
  const table = parseCSV('a,b\nx|y,z\nx,y|z');
  const r = validate(table, {version: 1, columns: [{name: 'a'}, {name: 'b'}], uniqueBy: ['a', 'b']});
  assert.equal(r.summary.passedRows, 2);
});
test('uniqueness is checked after optional trimming', () => {
  const table = parseCSV('v\n01\n 01');
  assert.equal(validate(table, config({}, {uniqueBy: ['v']})).summary.failedRows, 2);
  assert.equal(validate(table, config({}, {uniqueBy: ['v'], trim: false})).summary.failedRows, 0);
});
test('invalid type prevents misleading range and allowed-value errors', () => {
  const r = check('not-a-number', {type: 'integer', min: '1', allowed: ['2']}); assert.equal(r.issues.length, 1); assert.equal(r.issues[0].code, 'type');
});
test('rules round-trip through JSON and do not mutate inputs', () => {
  const table = parseCSV(sample.csv), before = JSON.stringify([table, sample.rules]);
  const r = validate(table, JSON.parse(JSON.stringify(sample.rules)));
  assert.equal(JSON.stringify([table, sample.rules]), before); assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});
test('zero data rows remain zero checked rows', () => {
  const r = validate(parseCSV('v\n'), config({required: true})); assert.equal(r.summary.checkedRows, 0); assert.equal(r.summary.passedRows, 0);
});
test('strict rule format rejects unknown fields, versions and duplicate names', () => {
  for (const bad of [null, [], {version: 2, columns: [{name: 'v'}]}, {...config({}), mystery: true}, config({required: 'yes'}), config({type: 'email'}), {version: 1, columns: [{name: 'v'}, {name: 'v'}]}, config({}, {uniqueBy: ['missing']}), config({}, {trim: 'true'})]) assert.throws(() => normalizeRules(bad));
});
test('invalid bounds and blank or multiline allowlists are rejected before checking', () => {
  for (const rule of [{type: 'text', min: '0'}, {type: 'integer', min: '1.5'}, {type: 'number', min: '2', max: '1'}, {type: 'date', min: '2026-02-30'}, {allowed: [1]}, {allowed: ['two\nlines']}, {allowed: ['']}, {allowed: [' ']}]) assert.throws(() => normalizeRules(config(rule)));
});
test('errors above the cap fail rather than report partial success', () => {
  const table = parseCSV('v,x\n' + ',value\n'.repeat(10001)); assert.throws(() => validate(table, config({required: true})), /10,000/);
});
test('prototype-like header names are ordinary data', () => {
  const r = validate(parseCSV('__proto__,constructor\n1,x'), {version: 1, columns: [{name: '__proto__', required: true}, {name: 'constructor', required: true}]});
  assert.equal(r.summary.passedRows, 1);
});
