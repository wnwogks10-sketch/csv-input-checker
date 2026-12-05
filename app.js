'use strict';
const $ = id => document.getElementById(id);
let table = null, rules = null, result = null, dataToken = 0, rulesToken = 0, autoRulesFile = null;
const types = {text: '텍스트', integer: '정수', number: '소수', date: '날짜'};
function invalidate(message = '규칙이나 파일이 바뀌었습니다. 다시 검사해 주세요.') {
  result = null; $('results').hidden = true; $('save-csv').disabled = $('save-json').disabled = true;
  $('error').textContent = ''; $('status').textContent = message;
}
function rulesEdited(message) {
  rulesToken++; autoRulesFile = null;
  invalidate(message);
  $('check').disabled = !table || !rules;
}
function freshRules() { return {version: 1, columns: table.headers.map(name => ({name, required: false, type: 'text'})), uniqueBy: [], trim: true, allowExtraColumns: true}; }
function readRules() {
  if (!rules) throw Error('검사 규칙을 먼저 준비해 주세요.');
  const columns = [], uniqueBy = [];
  for (const tr of $('rule-body').children) {
    const name = tr.dataset.name, type = tr.querySelector('[name=type]').value;
    const r = {name, required: tr.querySelector('[name=required]').checked, type};
    for (const key of ['min', 'max']) { const value = tr.querySelector(`[name=${key}]`).value; if (value !== '') r[key] = value; }
    const allowed = tr.querySelector('[name=allowed]').value.split(/\r?\n/).filter(x => x !== '');
    if (allowed.length) r.allowed = allowed;
    columns.push(r); if (tr.querySelector('[name=unique]').checked) uniqueBy.push(name);
  }
  return {version: 1, columns, uniqueBy, trim: $('trim').checked, allowExtraColumns: $('extra-columns').checked};
}
function renderRules(config) {
  rules = config; $('rule-body').replaceChildren();
  config.columns.forEach((rule, index) => {
    const tr = document.createElement('tr'); tr.dataset.name = rule.name; tr.dataset.index = index;
    const td = document.createElement('td'); td.textContent = rule.name; tr.append(td);
    for (const name of ['required', 'type', 'unique', 'min', 'max', 'allowed', 'delete']) {
      const cell = document.createElement('td'); let control;
      if (name === 'type') {
        control = document.createElement('select');
        Object.entries(types).forEach(([value, label]) => { const option = document.createElement('option'); option.value = value; option.textContent = label; control.append(option); });
        control.value = rule.type || 'text';
        control.addEventListener('change', () => { for (const key of ['min', 'max']) { const input = tr.querySelector(`[name=${key}]`); input.disabled = control.value === 'text'; if (input.disabled) input.value = ''; } });
      } else if (name === 'allowed') { control = document.createElement('textarea'); control.value = (rule.allowed || []).join('\n'); control.rows = 2; }
      else if (name === 'delete') {
        control = document.createElement('button'); control.textContent = '제외'; control.className = 'delete';
        control.addEventListener('click', () => { tr.remove(); rulesEdited(); });
      } else {
        control = document.createElement('input'); control.type = ['required', 'unique'].includes(name) ? 'checkbox' : 'text';
        if (name === 'required') control.checked = rule.required === true;
        if (name === 'unique') control.checked = config.uniqueBy.includes(rule.name);
        if (['min', 'max'].includes(name)) { control.value = rule[name] ?? ''; control.disabled = (rule.type || 'text') === 'text'; control.placeholder = '선택'; }
      }
      control.name = name; control.setAttribute('aria-label', `${rule.name} ${name}`);
      control.addEventListener('input', () => rulesEdited()); control.addEventListener('change', () => rulesEdited());
      cell.append(control); tr.append(cell);
    }
    $('rule-body').append(tr);
  });
  $('trim').checked = config.trim !== false; $('extra-columns').checked = config.allowExtraColumns !== false;
  $('rules-area').hidden = false; $('save-rules').disabled = false; $('check').disabled = !table; $('reset-rules').disabled = !table;
}
async function loadData() {
  const token = ++dataToken; invalidate('CSV를 읽고 있습니다.'); table = null; $('check').disabled = true; $('reset-rules').disabled = true;
  const file = $('data-file').files[0]; $('file-meta').textContent = file?.name || '선택한 파일 없음';
  if (!file) { $('status').textContent = 'CSV를 선택해 주세요.'; return; }
  try {
    if (file.size > CSVReview.LIMITS.bytes) throw Error('파일당 5 MB 이하로 나눠 주세요.');
    let text;
    try { text = new TextDecoder($('encoding').value, {fatal: true}).decode(await file.arrayBuffer()); }
    catch { throw Error('문자를 읽지 못했습니다. 인코딩 선택을 확인해 주세요.'); }
    if (token !== dataToken) return;
    const delimiter = $('delimiter').value; table = CSVReview.parseCSV(text, delimiter === 'tab' ? '\t' : delimiter);
    $('file-meta').textContent = `${file.name} · ${table.rows.length.toLocaleString('ko-KR')}행 · ${table.headers.length}열`;
    if (!rules || autoRulesFile === file) { renderRules(freshRules()); autoRulesFile = file; }
    else autoRulesFile = null;
    $('check').disabled = false; $('reset-rules').disabled = false;
    $('status').textContent = '현재 규칙으로 검사할 수 있습니다. 새 CSV를 골라도 기존 규칙은 유지됩니다.';
  } catch (error) { if (token === dataToken) { table = null; $('error').textContent = error.message; $('status').textContent = '파일을 확인한 뒤 다시 선택해 주세요.'; } }
}
function stat(label, number, cls = '') {
  const div = document.createElement('div'); div.className = 'stat ' + cls;
  const span = document.createElement('span'); span.textContent = label;
  const strong = document.createElement('strong'); strong.textContent = number.toLocaleString('ko-KR'); div.append(span, strong); $('stats').append(div);
}
function show() {
  const s = result.summary; $('stats').replaceChildren(); stat('검사한 행', s.checkedRows); stat('규칙 통과 행', s.passedRows, 'pass'); stat('오류가 있는 행', s.failedRows, 'error'); stat('오류 항목', s.issues);
  $('notice').replaceChildren();
  const labels = {schema_error: '열 구조 확인 필요 · 행 검사는 진행하지 않았습니다.', schema_only: '열 구조만 확인했습니다 · 행 검사 규칙이 없습니다.', checked: `전체 ${s.rows}행 검사 완료 · 통과 ${s.passedRows}행 + 오류 ${s.failedRows}행`};
  $('result-state').textContent = labels[result.state];
  if (result.state !== 'checked' || !s.rows) { const p = document.createElement('p'); p.className = 'notice'; p.textContent = result.state === 'schema_error' ? '누락된 열이나 허용하지 않은 추가 열을 먼저 확인하세요. 행 검사는 열 구조가 맞아야 진행합니다.' : result.state === 'schema_only' ? '필수값, 자료형, 허용값, 중복 기준 중 필요한 규칙을 지정해 주세요. 열 이름만 맞는 상태를 데이터 전체 통과로 보지 않습니다.' : '데이터 행이 없습니다. 규칙에 맞는 실제 값은 검사하지 않았습니다.'; $('notice').append(p); }
  $('issue-body').replaceChildren();
  for (const issue of result.issues.slice(0, 200)) {
    const tr = document.createElement('tr');
    for (const value of [issue.scope === 'schema' ? '열 구조' : '행', issue.line ?? '—', issue.column, issue.value, issue.message]) { const td = document.createElement('td'); td.textContent = String(value); tr.append(td); }
    $('issue-body').append(tr);
  }
  $('empty').hidden = result.issues.length > 0; $('issue-meta').textContent = `오류 ${s.issues.toLocaleString('ko-KR')}개 · 한 행에 여러 오류가 있을 수 있습니다. 화면은 처음 200개, 저장 파일은 전체 내역입니다.`;
  $('results').hidden = false; $('save-csv').disabled = $('save-json').disabled = false; $('status').textContent = labels[result.state];
}
function check() {
  if (!table) return;
  invalidate();
  try { result = InputCheck.validate(table, readRules()); show(); }
  catch (error) { $('error').textContent = error.message; $('status').textContent = '규칙을 확인한 뒤 다시 검사해 주세요.'; }
}
function download(name, content, type) { const url = URL.createObjectURL(new Blob([content], {type})); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
for (const id of ['data-file', 'encoding', 'delimiter']) $(id).addEventListener('change', loadData);
for (const id of ['trim', 'extra-columns']) $(id).addEventListener('change', () => rulesEdited());
$('check').addEventListener('click', check);
$('sample').addEventListener('click', () => { dataToken++; rulesToken++; autoRulesFile = null; invalidate(); $('data-file').value = ''; $('rules-file').value = ''; $('encoding').value = 'utf-8'; $('delimiter').value = ','; table = CSVReview.parseCSV(CheckerSample.csv); renderRules(InputCheck.normalizeRules(CheckerSample.rules)); $('file-meta').textContent = '가상 예제 · 6행 · 5열'; check(); });
$('clear').addEventListener('click', () => { dataToken++; rulesToken++; autoRulesFile = null; table = rules = null; invalidate('CSV를 선택하거나 가상 예제로 시작하세요.'); $('rules-area').hidden = true; $('rule-body').replaceChildren(); $('data-file').value = $('rules-file').value = $('new-column').value = ''; $('file-meta').textContent = '파일당 5 MB 이하 · 첫 행은 열 이름'; $('check').disabled = $('save-rules').disabled = true; $('encoding').value = 'utf-8'; $('delimiter').value = ','; });
$('reset-rules').addEventListener('click', () => { if (table) { rulesEdited('CSV 열로 규칙을 초기화했습니다. 행 검사 규칙을 지정해 주세요.'); renderRules(freshRules()); } });
$('add-column').addEventListener('click', () => {
  try { const config = readRules(), name = $('new-column').value; if (!name.trim()) throw Error('추가할 열 이름을 입력해 주세요.'); config.columns.push({name, type: 'text', required: false}); const next = InputCheck.normalizeRules(config); rulesEdited(); renderRules(next); $('new-column').value = ''; } catch (error) { $('error').textContent = error.message; }
});
$('save-rules').addEventListener('click', () => { try { download('input-rules.json', JSON.stringify(InputCheck.normalizeRules(readRules()), null, 2) + '\n', 'application/json'); } catch (error) { $('error').textContent = error.message; } });
$('import-rules').addEventListener('click', () => { $('rules-file').value = ''; $('rules-file').click(); });
$('rules-file').addEventListener('change', async () => {
  const file = $('rules-file').files[0]; if (!file) return;
  const token = ++rulesToken; invalidate('규칙을 읽고 있습니다.'); $('check').disabled = true;
  try { if (file.size > 200000) throw Error('규칙 JSON은 200 KB 이하로 나눠 주세요.'); const text = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer()); const next = InputCheck.normalizeRules(JSON.parse(text)); if (token !== rulesToken) return; autoRulesFile = null; invalidate(); renderRules(next); $('status').textContent = '규칙을 불러왔습니다. CSV를 선택하거나 입력 검사하기를 눌러 주세요.'; } catch (error) { if (token === rulesToken) { $('error').textContent = '규칙을 읽지 못했습니다: ' + error.message; $('status').textContent = '기존 규칙은 유지했습니다. JSON 내용을 확인해 주세요.'; } } finally { if (token === rulesToken) $('check').disabled = !table || !rules; }
});
$('save-csv').addEventListener('click', () => { if (result) download('input-issues.csv', CSVReview.csv([['scope', 'line', 'column', 'code', 'value', 'message'], ...result.issues.map(r => [r.scope, r.line ?? '', r.column, r.code, r.value, r.message])]), 'text/csv;charset=utf-8'); });
$('save-json').addEventListener('click', () => { if (result) download('input-check-result.json', JSON.stringify(result, null, 2) + '\n', 'application/json'); });
