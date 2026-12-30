// Round Z：續報表單填寫（已經合併了原本獨立的「學員志願總覽」分頁）清單
// 裡，已經對應到上一季正式生的那一列，「學員」欄要改顯示對應到的本名
// （而不是填表時打的英文小名/暱稱），並且附註原始填寫的字；未對應、或
// 標記「查無此人」的仍然顯示原始填寫的字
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

sandbox._rvPrevSeasonSlots = function (h) {
  if (h === 'B') {
    return [
      { day: '二', time: '11:40', cls: 'A', teacher: 'CP', students: [{ name: '李昊澤' }] }
    ];
  }
  if (h === 'X') {
    return [
      { day: '三', time: '15:00', cls: 'B', teacher: '小美老師', students: [{ name: '陳小美' }] }
    ];
  }
  return [];
};

const elements = {
  'rv-form-hall': { value: '' },
  'rv-form-status': { value: '' },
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
sandbox.RVstuMatchRender = () => {};

// RV_RAW：一筆已經靠自動對到（陳小美，姓名完全一樣，單一候選），
// 一筆是靠人工 override 對到的（Ryan -> 李昊澤），一筆完全沒對到/查無此人（Guest）
sandbox.RV_RAW = [
  { name: '陳小美', hall: '西屯', plan: 'same', fallback: '', cur_cls: 'B', submit: '2026-12-20 10:00:00', wls: [] },
  { name: 'Ryan', hall: '北屯', plan: 'change', fallback: '', cur_cls: 'A', submit: '2026-12-26 13:01:00', wls: [] },
  { name: 'Guest', hall: '北屯', plan: 'same', fallback: '', cur_cls: '--', submit: '2026-12-27 09:00:00', wls: [] }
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

// 找到北屯 A 週二 11:40 CP 李昊澤那一筆的 key，設成 Ryan 的 override
const roster = sandbox._rvBuildFormalRoster();
const liEntry = roster.find(r => r.name === '李昊澤');
sandbox._rvSetStuMatch({ 'Ryan': liEntry.key, 'Guest': 'NONE' });

sandbox.RVformFillRender();
const rendered = elements['rv-form-body'].innerHTML;

assert(rendered.indexOf('李昊澤') >= 0, '人工 override 對應到李昊澤，清單應該顯示本名李昊澤');
assert(rendered.indexOf('填表：Ryan') >= 0, '應該附註原始填寫的字 Ryan');
assert(rendered.indexOf('陳小美') >= 0, '自動對到（姓名一致、單一候選）的也要顯示本名');
// 陳小美原始填的就是本名，不該多出「填表：陳小美」的附註
assert(rendered.indexOf('填表：陳小美') < 0, '原始填寫跟本名相同時，不該多顯示一行重複的填表附註');
assert(rendered.indexOf('>Guest<') >= 0 || rendered.indexOf('Guest</div>') >= 0, '標記查無此人的仍然顯示原始填寫的字 Guest');
assert(rendered.indexOf('填表：Guest') < 0, '查無此人的不需要附註（跟原始顯示的字一樣）');

// ---- 搜尋框輸入對應到的本名（李昊澤），也要找得到 Ryan 這筆 ----
elements['rv-form-q'] = { value: '李昊澤' };
sandbox.RVformFillRender();
var renderedByRealName = elements['rv-form-body'].innerHTML;
assert(renderedByRealName.indexOf('填表：Ryan') >= 0, '用對應到的本名搜尋也要找得到原本叫 Ryan 的這筆');

// ---- 搜尋原始填寫的字（Ryan）仍然要找得到，不能因為改成先算對應名稱就失效 ----
elements['rv-form-q'] = { value: 'ryan' };
sandbox.RVformFillRender();
var renderedByRawName = elements['rv-form-body'].innerHTML;
assert(renderedByRawName.indexOf('李昊澤') >= 0, '用原始填寫的字 Ryan 搜尋也要找得到（显示成李昊澤）的這筆');

// ---- Round AM：整列可以點擊開啟編輯視窗，不用特別點「編輯」兩個字的按鈕
// （「編輯」按鈕本身也拿掉了，改成點列的任何地方都能開）----
elements['rv-form-q'] = { value: '' };
sandbox.RVformFillRender();
var renderedClickable = elements['rv-form-body'].innerHTML;
assert(renderedClickable.indexOf("<tr onclick=\"RVstuEditOpen('陳小美','2026-12-20 10:00:00')\" style=\"cursor:pointer\">") >= 0,
  '陳小美那一列應該整列可點擊，點擊會呼叫 RVstuEditOpen 帶正確的 name/submit');
assert(renderedClickable.indexOf('>編輯<') < 0, '原本獨立的「編輯」按鈕應該拿掉，改成點整列');
// 2026-12-29修正：陳小美不是手動代填(source不是manual)，但現在不分來源
// 每一列都要有刪除按鈕（之前「續報表單填寫」跟「學員志願總覽」合併時誤
// 把這個弄丟了，Kelvin反映「每一筆資訊的刪除鍵不見了」），只是按鈕字樣
// 跟manual代填的「刪除代填」不同，是單純的「刪除」
var delIdx = renderedClickable.indexOf("RVstuDeleteEntry('陳小美'");
assert(delIdx >= 0, '陳小美雖然不是手動代填，現在也應該要有刪除按鈕');
var chenRowStart3 = renderedClickable.indexOf('陳小美');
var chenRowEnd3 = renderedClickable.indexOf('</tr>', chenRowStart3);
var chenRow3 = renderedClickable.slice(chenRowStart3, chenRowEnd3);
assert(chenRow3.indexOf('>刪除<') >= 0, '陳小美的刪除按鈕字樣應該是單純的「刪除」，不是「刪除代填」：' + chenRow3);

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
