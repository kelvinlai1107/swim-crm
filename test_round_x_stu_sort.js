// Round X：續報表單填寫（已合併原本獨立的「學員志願總覽」分頁）的已填表
// 列表，統一按填表時間從新到舊排列，不論手動 Excel 匯入或 Webhook 自動
// 匯入，陣列原本的順序為何都一樣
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
sandbox.alert = () => {};
const store = {};
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; }
};
sandbox._curSeason = '27S1';
sandbox.CLS_TC = {};
sandbox._rvPrevSeasonSeat = function(h){ return []; };
sandbox.HCL = {};
sandbox.RVstuMatchRender = () => {};

// 4位學員都在西屯，姓名各自唯一、能跟正式生名單1:1對到，這樣排序結果
// 只取決於填表時間，不會受姓名對應邏輯干擾
sandbox._rvPrevSeasonSlots = function (h) {
  if (h !== 'X') return [];
  return [
    { day: '二', time: '09:00', cls: 'A', teacher: 'T1', students: [{ name: 'A' }] },
    { day: '二', time: '09:00', cls: 'A', teacher: 'T1', students: [{ name: 'B' }] },
    { day: '二', time: '09:00', cls: 'A', teacher: 'T1', students: [{ name: 'C' }] },
    { day: '二', time: '09:00', cls: 'A', teacher: 'T1', students: [{ name: 'D' }] }
  ];
};

const elements = {
  'rv-form-hall': { value: '' },
  // 只看「已填」，避免沒有填表紀錄的人被當成「未填」的列一起列出來，
  // 干擾這裡只關心已填列排序的判斷
  'rv-form-status': { value: 'filled' },
  'rv-form-q': { value: '' },
  'rv-plan': { value: '', style: {} },
  'rv-form-stats': { innerHTML: '' },
  'rv-form-body': { innerHTML: '' }
};
sandbox.document = {
  getElementById: (id) => elements[id],
  createElement: () => ({ classList: { add() {}, remove() {} } }),
  body: { appendChild() {} }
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
  extractFn('_rvStartDtKey') + '\n' +
  extractFn('RVstuGetStartDt') + '\n' +
  extractFn('_rvNormDt') + '\n' +
  extractFn('_rvIsBeforeStart') + '\n' +
  extractFn('RVformFillRender') + '\n';

vm.createContext(sandbox);
vm.runInContext(code, sandbox);

function order(rows) {
  sandbox.RV_RAW = rows.map(function (r) {
    return { name: r.name, hall: '西屯', plan: 'same', fallback: '', cur_cls: 'A', submit: r.submit, wls: [] };
  });
  sandbox.RVformFillRender();
  var rendered = elements['rv-form-body'].innerHTML;
  var names = ['A', 'B', 'C', 'D'].filter(function (n) { return rendered.indexOf('>' + n + '<') >= 0; });
  // 依出現在畫面上的先後位置排序，還原實際排列順序
  names.sort(function (a, b) { return rendered.indexOf('>' + a + '<') - rendered.indexOf('>' + b + '<'); });
  return names.join(',');
}

// 模擬「手動 Excel 匯入」常見順序（Excel 本身新到舊）跟
// 「Webhook 自動匯入」常見順序（新的 push 到陣列最後）混在一起，
// 排序後都應該統一變成新到舊
var result = order([
  { name: 'A', submit: '2026-12-20 10:00:00' },
  { name: 'B', submit: '2026-12-28 09:00:00' },
  { name: 'C', submit: '2026-12-25 15:00:00' },
  { name: 'D', submit: '2026-12-28 14:54:55' } // 最新
]);
assert(result === 'D,B,C,A', '依填表時間從新到舊排序，不管原本陣列順序為何：' + result);

// 邊界：submit 缺值，不應該讓排序噴錯、也不應該排到最前面
var withMissing = order([
  { name: 'A', submit: '2026-12-01 00:00:00' },
  { name: 'B', submit: '' }
]);
assert(withMissing === 'A,B', 'submit 缺值的排到後面，不應該讓排序噴錯：' + withMissing);

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
