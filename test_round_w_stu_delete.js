// Round W：學員志願總覽新增「刪除」功能測試
const fs = require('fs');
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
function assert(cond, msg) {
  if (cond) { passed++; } else { failed++; console.log('FAIL: ' + msg); }
}

// 設定一個最小的假環境，讓抽出來的函式可以直接 eval 執行
global.window = global;
global.RV_RAW = [];
global.RV_DUPS = [];
global.RV_CHOICES = {};
global.confirm = () => true; // 測試時一律當作使用者按了「確定」
let renderCalls = { stu: 0, trial: 0 };
global.RVstuRender = () => { renderCalls.stu++; };
global.RVrender = () => { renderCalls.trial++; };
global.localStorage = { setItem: () => {}, getItem: () => null };
global._curSeason = '27S1';

eval(extractFn('RVgetRawEntry'));
eval(extractFn('_rvEntryKey'));
eval(extractFn('_rvBaselineKey'));
eval(extractFn('_rvGetBaseline'));
eval(extractFn('_rvSetBaseline'));
eval(extractFn('_rvTombstoneKey'));
eval(extractFn('_rvGetTombstones'));
eval(extractFn('_rvSetTombstones'));
eval(extractFn('_rvMergeTombstones'));
eval(extractFn('_rvTombstoneAt'));
eval(extractFn('_rvMarkDeleted'));
eval(extractFn('_rvMergeRaw'));
eval(extractFn('_rvSaveRaw'));
eval(extractFn('_rvSaveChoices'));
eval(extractFn('RVrebuildDups'));
eval(extractFn('RVbuildWL'));
function RVrenderDups(){} // RVdupsDeleteEntry 內部會呼叫，這裡給個假的樁函式避免需要真的 DOM
eval(extractFn('RVdupsDeleteEntry'));
eval(extractFn('RVstuDeleteEntry'));

// ---- Case 1：正常刪除一筆資料 ----
RV_RAW = [
  { name: '王小明', hall: '西屯', plan: 'same', submit: '2026-12-28 10:00:00', wls: [] },
  { name: '陳小華', hall: '北屯', plan: 'change', submit: '2026-12-27 09:00:00', wls: [] }
];
renderCalls = { stu: 0, trial: 0 };
RVstuDeleteEntry('王小明', '2026-12-28 10:00:00');
assert(RV_RAW.length === 1, 'Case1: 刪除後只剩一筆');
assert(RV_RAW[0].name === '陳小華', 'Case1: 剩下的是沒被刪的那一筆');
assert(renderCalls.stu === 1, 'Case1: 有刷新學員志願總覽畫面');
assert(renderCalls.trial === 1, 'Case1: 有刷新劃位試排畫面');

// ---- Case 2：使用者在確認視窗按取消，不應該刪除 ----
global.confirm = () => false;
RV_RAW = [{ name: '測試取消', hall: '西屯', plan: 'same', submit: '2026-12-28 11:00:00', wls: [] }];
renderCalls = { stu: 0, trial: 0 };
RVstuDeleteEntry('測試取消', '2026-12-28 11:00:00');
assert(RV_RAW.length === 1, 'Case2: 取消後資料不應該被刪除');
assert(renderCalls.stu === 0, 'Case2: 取消後不應該刷新畫面');

// ---- Case 3：找不到對應的姓名/送出時間，不應該報錯、也不應該誤刪其他筆 ----
global.confirm = () => true;
RV_RAW = [{ name: '王小明', hall: '西屯', plan: 'same', submit: '2026-12-28 10:00:00', wls: [] }];
renderCalls = { stu: 0, trial: 0 };
RVstuDeleteEntry('不存在的人', '2026-01-01 00:00:00');
assert(RV_RAW.length === 1, 'Case3: 找不到對應資料時，原本的資料不受影響');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
