// Round BO：續報表單填寫新增「換班原因」篩選器。Kelvin要求：篩選方案選到
// 「換班續報」時，再跳出一個篩選器可以選換班原因（能力升級/年紀超過/原
// 時間無法/其他），資料本身(change_reason)跟分類函式(_rvShortReason)都已
// 經現成在用，這次只新增這個篩選器的UI顯示/隱藏跟過濾邏輯。
const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

function extractFn(name) {
  const re = new RegExp('function\\s+' + name + '\\s*\\([^)]*\\)\\s*\\{');
  const m = re.exec(html);
  if (!m) throw new Error('function not found: ' + name);
  let i = m.index + m[0].length;
  let depth = 1;
  const start = m.index;
  while (depth > 0 && i < html.length) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}') depth--;
    i++;
  }
  return html.slice(start, i);
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

const sandbox = {};
sandbox.window = sandbox;
sandbox.alert = (m) => { sandbox._lastAlert = m; };
const store = {};
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; }
};
sandbox._curSeason = '27S1';
sandbox.CLS_TC = {};
sandbox._rvPrevSeasonSeat = function(h){ return []; };
sandbox.HCL = { '西屯': 't-bl', '北屯': 't-pu' };
sandbox.RV_MATCH_NONE_LABEL = '（查無此人）';
sandbox.RV_EDIT_HALL_OPTS = ['西屯', '北屯'];
sandbox.RV_EDIT_CLASS_OPTS = ['親子A', '親子B', '幼兒C', '幼兒D', '兒童E', '兒童F'];
sandbox.RV_EDIT_DAY_OPTS = ['二', '三', '四', '五', '六'];
sandbox.RV_CHOICES = {};

// 西屯：小明(能力升級換班)、小美(原時間無法換班)、小華(原班續報)
sandbox._rvPrevSeasonSlots = function (h) {
  if (h === 'X') {
    return [
      { day: '二', time: '09:30', cls: 'A', teacher: 'CP', students: [{ name: '小明' }] },
      { day: '三', time: '15:00', cls: 'B', teacher: '小美老師', students: [{ name: '小美' }] },
      { day: '四', time: '16:00', cls: 'C', teacher: 'Lisa', students: [{ name: '小華' }] }
    ];
  }
  return [];
};

sandbox.RV_RAW = [
  { name: '小明', hall: '西屯', plan: 'change', fallback: '', cur_cls: 'A', submit: '2026-12-20 10:00:00', wls: [], change_reason: '能力升級要換班' },
  { name: '小美', hall: '西屯', plan: 'change', fallback: '', cur_cls: 'B', submit: '2026-12-20 10:05:00', wls: [], change_reason: '單純原本時間無法安排' },
  { name: '小華', hall: '西屯', plan: 'same', fallback: '', cur_cls: 'C', submit: '2026-12-20 10:10:00', wls: [] }
];

const elements = {
  'rv-form-hall': { value: '' },
  'rv-form-status': { value: '' },
  'rv-form-q': { value: '' },
  'rv-plan': { value: '', style: {} },
  'rv-plan-reason': { value: '', style: {} },
  'rv-followup-status': { value: '', style: {} },
  'rv-form-stats': { innerHTML: '' },
  'rv-form-body': { innerHTML: '' },
  'rv-form-th-wl': { textContent: '' },
  'rv-form-th-fb': { textContent: '' },
  'rv-form-th-submit': { textContent: '' }
};
sandbox.document = {
  getElementById: (id) => elements[id],
  createElement: () => ({ classList: { add(){}, remove(){} }, style: {} }),
  body: { appendChild: () => {} }
};

const code =
  extractFn('_rvClassLetters') + '\n' +
  extractFn('_rvBuildFormalRoster') + '\n' +
  extractFn('_rvHistTagsHtml') + '\n' +
  extractFn('_trialDedupedByName') + '\n' +
  extractFn('_rvStuMatchKey') + '\n' +
  extractFn('_rvGetStuMatch') + '\n' +
  extractFn('_rvSetStuMatch') + '\n' +
  extractFn('_rvMatchRoster') + '\n' +
  extractFn('_rvStuStats') + '\n' +
  extractFn('_rvShortReason') + '\n' +
  extractFn('RVformFillRender') + '\n' +
  extractFn('RVgetRawEntry') + '\n' +
  extractFn('_rvEntryKey') + '\n' +
  extractFn('_rvTombstoneKey') + '\n' +
  extractFn('_rvGetTombstones') + '\n' +
  extractFn('_rvFollowupKey') + '\n' +
  extractFn('_rvGetFollowups') + '\n' +
  extractFn('_rvGetFollowupList') + '\n' +
  extractFn('_rvLatestFollowup') + '\n' +
  extractFn('_rvFmtDeletedAt') + '\n';

vm.createContext(sandbox);
vm.runInContext(code, sandbox);
['RVstuMatchRender', '_rvGetEarlyRejected'].forEach(function(fn){ sandbox[fn] = undefined; });

// ---- 預設狀態：#rv-plan-reason應該是隱藏的（方案篩選不是「換班續報」）----
sandbox.RVformFillRender();
assert(elements['rv-plan-reason'].style.display === 'none', '預設沒有篩「換班續報」時，換班原因篩選器應該隱藏');
var allBody = elements['rv-form-body'].innerHTML;
assert(allBody.indexOf('小明') >= 0 && allBody.indexOf('小美') >= 0 && allBody.indexOf('小華') >= 0, '沒有篩選時，三個人都要出現');

// ---- 切到「換班續報」：篩選器應該顯示出來，但還沒選原因時不影響結果 ----
elements['rv-plan'] = { value: 'change', style: {} };
sandbox.RVformFillRender();
assert(elements['rv-plan-reason'].style.display === '', '篩方案=「換班續報」時，換班原因篩選器應該顯示出來');
var changeBody = elements['rv-form-body'].innerHTML;
assert(changeBody.indexOf('小明') >= 0 && changeBody.indexOf('小美') >= 0, '篩「換班續報」時，小明、小美都要在（兩人都是換班）');
assert(changeBody.indexOf('小華') < 0, '篩「換班續報」時，原班續報的小華不應該出現');

// ---- 再選「能力升級」：只剩小明 ----
elements['rv-plan-reason'] = { value: '能力升級', style: {} };
sandbox.RVformFillRender();
var reasonBody = elements['rv-form-body'].innerHTML;
assert(reasonBody.indexOf('小明') >= 0, '換班原因篩「能力升級」時，小明（能力升級要換班）要在');
assert(reasonBody.indexOf('小美') < 0, '換班原因篩「能力升級」時，小美（原時間無法）不應該出現');

// ---- 換選「原時間無法」：只剩小美 ----
elements['rv-plan-reason'] = { value: '原時間無法', style: {} };
sandbox.RVformFillRender();
var reasonBody2 = elements['rv-form-body'].innerHTML;
assert(reasonBody2.indexOf('小美') >= 0, '換班原因篩「原時間無法」時，小美要在');
assert(reasonBody2.indexOf('小明') < 0, '換班原因篩「原時間無法」時，小明不應該出現');

// ---- 換班原因篩選器只對「換班續報」有效：方案篩選切回「所有方案」後，
//      就算換班原因篩選器還留著舊值，也不應該拿來過濾 ----
elements['rv-plan'] = { value: '', style: {} };
sandbox.RVformFillRender();
assert(elements['rv-plan-reason'].style.display === 'none', '方案篩選切回「所有方案」時，換班原因篩選器要跟著隱藏');
var backToAll = elements['rv-form-body'].innerHTML;
assert(backToAll.indexOf('小明') >= 0 && backToAll.indexOf('小美') >= 0 && backToAll.indexOf('小華') >= 0, '方案篩選切回「所有方案」後，換班原因篩選器的舊值不應該繼續生效，三個人都要出現');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
