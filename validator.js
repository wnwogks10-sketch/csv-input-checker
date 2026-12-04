(function (root) {
  'use strict';
  const TYPES = ['text', 'integer', 'number', 'date'];
  const MAX_ISSUES = 10000;
  const die = message => { throw Error(message); };
  function isDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    if (y < 1 || m < 1 || m > 12 || d < 1) return false;
    const days = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return d <= days[m - 1];
  }
  function decimal(s, integer = false) {
    if (typeof s !== 'string' || s.length > 100 || !(integer ? /^[+-]?\d+$/ : /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/).test(s)) return null;
    const negative = s.startsWith('-');
    const [whole, fraction = ''] = s.replace(/^[+-]/, '').split('.');
    return {value: BigInt((whole || '0') + fraction) * (negative ? -1n : 1n), scale: fraction.length};
  }
  function order(a, b, type) {
    if (type === 'date') return a < b ? -1 : a > b ? 1 : 0;
    const x = decimal(a, type === 'integer'), y = decimal(b, type === 'integer');
    if (!x || !y) die('값 범위의 숫자 형식을 확인해 주세요.');
    const scale = Math.max(x.scale, y.scale);
    const left = x.value * 10n ** BigInt(scale - x.scale), right = y.value * 10n ** BigInt(scale - y.scale);
    return left < right ? -1 : left > right ? 1 : 0;
  }
  function knownKeys(object, allowed, where) {
    if (!object || typeof object !== 'object' || Array.isArray(object)) die(`${where}: 객체가 필요합니다.`);
    if (Object.keys(object).some(k => !allowed.includes(k))) die(`${where}: 지원하지 않는 설정 이름이 있습니다.`);
  }
  function normalizeRules(input) {
    knownKeys(input, ['version', 'columns', 'uniqueBy', 'trim', 'allowExtraColumns'], '규칙');
    if (input.version !== 1) die('규칙 version은 1이어야 합니다.');
    if (!Array.isArray(input.columns) || !input.columns.length || input.columns.length > 200) die('검사할 열은 1~200개로 지정해 주세요.');
    for (const name of ['trim', 'allowExtraColumns']) if (input[name] !== undefined && typeof input[name] !== 'boolean') die(`${name}은 true 또는 false여야 합니다.`);
    const trim = input.trim !== false, allowExtraColumns = input.allowExtraColumns !== false;
    const columns = input.columns.map((r, i) => {
      knownKeys(r, ['name', 'required', 'type', 'min', 'max', 'allowed'], `${i + 1}번째 열`);
      if (typeof r.name !== 'string' || !r.name.trim() || r.name.length > 200) die('열 이름은 비어 있지 않은 200자 이하의 문자열이어야 합니다.');
      if (r.required !== undefined && typeof r.required !== 'boolean') die(`${r.name}: 필수 여부를 확인해 주세요.`);
      const type = r.type ?? 'text';
      if (!TYPES.includes(type)) die(`${r.name}: 지원하지 않는 자료형입니다.`);
      const out = {name: r.name, required: r.required === true, type};
      for (const bound of ['min', 'max']) {
        if (r[bound] === undefined) continue;
        if (type === 'text' || typeof r[bound] !== 'string' || !(type === 'date' ? isDate(r[bound]) : decimal(r[bound], type === 'integer'))) die(`${r.name}: 범위는 자료형에 맞는 문자열로 지정해 주세요.`);
        out[bound] = r[bound];
      }
      if (out.min !== undefined && out.max !== undefined && order(out.min, out.max, type) > 0) die(`${r.name}: 최솟값이 최댓값보다 큽니다.`);
      if (r.allowed !== undefined) {
        if (!Array.isArray(r.allowed) || r.allowed.length > 200 || r.allowed.some(v => typeof v !== 'string' || !v.trim() || v.length > 100000 || /[\r\n]/.test(v))) die(`${r.name}: 허용값은 빈 값과 줄바꿈 없는 문자열 배열 200개 이하로 지정해 주세요.`);
        out.allowed = r.allowed.slice();
      }
      return out;
    });
    const names = columns.map(r => r.name);
    if (new Set(names).size !== names.length) die('규칙의 열 이름이 중복됩니다.');
    const uniqueBy = input.uniqueBy ?? [];
    if (!Array.isArray(uniqueBy) || new Set(uniqueBy).size !== uniqueBy.length || uniqueBy.some(k => !names.includes(k))) die('중복 기준은 규칙에 있는 열에서 중복 없이 선택해 주세요.');
    return {version: 1, columns, uniqueBy: uniqueBy.slice(), trim, allowExtraColumns};
  }
  function validate(table, config) {
    const rules = normalizeRules(config), issues = [], failedLines = new Set();
    const norm = text => rules.trim ? text.trim() : text;
    const names = rules.columns.map(r => r.name);
    const add = issue => { if (issues.length >= MAX_ISSUES) die('오류가 10,000개를 넘습니다. 파일이나 검사 규칙을 나눠 주세요.'); issues.push(issue); if (issue.scope === 'row') failedLines.add(issue.line); };
    for (const name of names) if (!table.headers.includes(name)) add({scope: 'schema', line: null, column: name, code: 'missing_column', value: '', message: '규칙에 있는 열이 CSV에 없습니다.'});
    if (!rules.allowExtraColumns) for (const name of table.headers) if (!names.includes(name)) add({scope: 'schema', line: null, column: name, code: 'extra_column', value: '', message: '규칙에 없는 추가 열입니다.'});
    function result(state, checkedRows) {
      return {version: 1, state, rules, headers: table.headers.slice(), summary: {rows: table.rows.length, checkedRows, passedRows: checkedRows - failedLines.size, failedRows: failedLines.size, issues: issues.length}, issues};
    }
    if (issues.length) return result('schema_error', 0);
    const hasRowRules = rules.uniqueBy.length || rules.columns.some(r => r.required || r.type !== 'text' || r.allowed?.length);
    if (!hasRowRules) return result('schema_only', 0);
    const prepared = rules.columns.map(r => ({...r, index: table.headers.indexOf(r.name), allowedSet: new Set((r.allowed || []).map(norm))}));
    for (const row of table.rows) {
      for (const rule of prepared) {
        const raw = row.values[rule.index], value = norm(raw);
        const issue = (code, message) => add({scope: 'row', line: row.line, column: rule.name, code, value: raw, message});
        if (!value.trim()) { if (rule.required) issue('required', '필수값이 비어 있습니다.'); continue; }
        const goodType = rule.type === 'text' || (rule.type === 'date' ? isDate(value) : decimal(value, rule.type === 'integer'));
        if (!goodType) { issue('type', rule.type === 'date' ? '실제 날짜를 YYYY-MM-DD 형식으로 입력해 주세요.' : rule.type === 'integer' ? '정수 형식이 아닙니다. 쉼표·소수·지수 표기는 허용하지 않습니다.' : '소수 형식이 아닙니다. 쉼표·지수 표기는 허용하지 않습니다.'); continue; }
        if (rule.min !== undefined && order(value, rule.min, rule.type) < 0) issue('min', `최솟값 ${rule.min}보다 작습니다.`);
        if (rule.max !== undefined && order(value, rule.max, rule.type) > 0) issue('max', `최댓값 ${rule.max}보다 큽니다.`);
        if (rule.allowedSet.size && !rule.allowedSet.has(value)) issue('allowed', '허용값 목록에 없습니다.');
      }
    }
    if (rules.uniqueBy.length) {
      const positions = rules.uniqueBy.map(k => table.headers.indexOf(k)), groups = new Map();
      for (const row of table.rows) {
        const values = positions.map(i => norm(row.values[i]));
        if (values.some(v => !v.trim())) continue;
        const key = JSON.stringify(values);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      }
      for (const [key, rows] of groups) if (rows.length > 1) for (const row of rows) add({scope: 'row', line: row.line, column: rules.uniqueBy.join(' + '), code: 'duplicate', value: key, message: `같은 기준값이 ${rows.length}행에 있습니다. 첫 시작 줄: ${rows[0].line}`});
    }
    issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
    return result('checked', table.rows.length);
  }
  const api = {TYPES, MAX_ISSUES, isDate, normalizeRules, validate};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.InputCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
