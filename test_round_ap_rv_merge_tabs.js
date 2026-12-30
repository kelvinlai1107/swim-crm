// Round AP：原本「續報表單填寫」「學員志願總覽」兩個獨立分頁合併成一個
// 「續報表單填寫」分頁——(1) nav 上不應該再有獨立的「學員志願總覽」分頁；
// (2) 預設篩選器要停在「已填」；(3) 對不到任何正式生名單位子的填表資料
// （查無此人/人名對不到），不能因為合併成以正式生名單為主幹的列表而消失，
// 一樣要能看得到、點得到、編輯/刪除得到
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

// ---- (1) nav 上不應該再有獨立的「學員志願總覽」分頁按鈕，也不應該再有
// 舊的 rv-stu 分頁容器或它專屬的篩選欄位 ----
assert(html.indexOf('rv-tab-stu') < 0, '不應該再有獨立的「學員志願總覽」分頁按鈕(rv-tab-stu)');
assert(html.indexOf('id="rv-stu"') < 0, '不應該再有獨立的學員志願總覽分頁容器(id="rv-stu")');
assert(html.indexOf('rv-stu-match-panel') < 0, '舊的rv-stu-match-panel應該已經不再使用（改用rv-form-stats）');
assert(html.indexOf('id="rv-stu-body"') < 0, '不應該再有獨立的rv-stu-body表格內容容器');
assert(html.indexOf('id="rv-hall2"') < 0, '不應該再有跟rv-form-hall重複的rv-hall2欄位');

// ---- (2) 續報表單填寫的篩選器預設要停在「已填」----
assert(html.indexOf('<option value="filled" selected>已填</option>') >= 0,
  '「填表狀態」篩選器預設值要停在「已填」，而不是「全部」');

// ---- (3) 對不到人的填表資料不會消失 ----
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
sandbox._rvPrevSeasonSlots = function (h) {
  if (h !== 'X') return [];
  return [{ day: '二', time: '09:00', cls: 'A', teacher: 'T1', students: [{ name: '王小明' }] }];
};

const elements = {
  'rv-form-hall': { value: '' },
  'rv-form-status': { value: '' }, // 全部：已填+未填都要出現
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

// 王小明：正常對到正式生名單。離職家長誤填的「測試的人」：姓名在正式生
// 名單裡完全找不到對應（_rvMatchRoster 會把它丟進unresolved，不會出現在
// matchedByName 裡），這種「對不到人」的填表資料，以前只有在「學員志願
// 總覽」能看到，合併後也不能漏掉
sandbox.RV_RAW = [
  { name: '王小明', hall: '西屯', plan: 'same', fallback: '', cur_cls: 'A', submit: '2026-12-20 10:00:00', wls: [] },
  { name: '測試的人', hall: '西屯', plan: 'rest', fallback: '', cur_cls: '--', submit: '2026-12-21 08:00:00', wls: [], rest_reason: '誤填的測試資料' }
];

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

sandbox.RVformFillRender();
var rendered = elements['rv-form-body'].innerHTML;
assert(rendered.indexOf('王小明') >= 0, '正常對到正式生名單的王小明要在列表裡');
assert(rendered.indexOf('測試的人') >= 0, '對不到任何正式生名單位子的「測試的人」不應該因為合併分頁就消失不見');
assert(rendered.indexOf('不續報') >= 0, '「測試的人」的填表內容(方案：不續報)也要能看得到，不是只顯示一個「已填」');
assert(rendered.indexOf("RVstuEditOpen('測試的人','2026-12-21 08:00:00')") >= 0,
  '「測試的人」這一列也要能點擊開啟編輯視窗');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
