// Round CU：Kelvin反映這個CRM是單一HTML檔案做的工具，不同功能頁沒有各自
// 獨立的網址，每次重新整理瀏覽器都固定跳回第一個有權限的頁面（通常是儀表
// 板首頁），就算重新整理前明明停在「續報作業→劃位試排」這種比較深層的畫
// 面也一樣，想重新整理讓劃位試排表更新時特別麻煩，還要一頁一頁切回去。
//
// 修法：用網址列#後面那段(hash)記住目前停在哪個主頁面、如果是「續報作業」
// 頁則連同哪個分頁一起記下來，每次切換頁面/分頁都更新；重新整理後改成優
// 先依照這個hash還原，hash是空的/格式不對/這個帳號沒有權限看，才退回原本
// 「固定跳到第一個有權限頁面」的行為（不會透過hash繞過權限限制）。
//
// 這份測試驗證三個新函式的純邏輯部分：
// 1) _navParseHash()：各種hash字串能不能正確解析出page/subtab
// 2) _navPageAllowed()：能不能正確反查「這個頁面屬於哪個功能」再去看允不
//    允許——特別是"students"這個功能的ni陣列同時涵蓋"students"/"formal"/
//    "classmgmt"三個不同頁面這種多對一的情況
// 3) G()/RVtab()有沒有正確呼叫_navHashSet()把目前頁面/分頁寫進hash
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
function extractVar(name) {
  const re = new RegExp('var\\s+' + name + '\\s*=\\s*\\[[^\\]]*\\]\\s*;');
  const m = re.exec(html);
  if (!m) throw new Error('var not found: ' + name);
  return m[0];
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

// ---- Part 1：_navParseHash() ----
(function () {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(extractVar('RV_TAB_NAMES') + '\n' + extractFn('_navParseHash'), sandbox);

  assert(JSON.stringify(sandbox._navParseHash('')) === JSON.stringify({ page: null, subtab: null }),
    '空字串(從沒設定過hash)應該解析成page/subtab都是null');
  assert(JSON.stringify(sandbox._navParseHash('#')) === JSON.stringify({ page: null, subtab: null }),
    '只有#、後面沒有內容時也應該解析成page/subtab都是null');
  assert(JSON.stringify(sandbox._navParseHash('#dashboard')) === JSON.stringify({ page: 'dashboard', subtab: null }),
    '#dashboard這種沒有分頁的單純頁面，應該解析出page="dashboard"，subtab是null');
  assert(JSON.stringify(sandbox._navParseHash('#renewal/trial')) === JSON.stringify({ page: 'renewal', subtab: 'trial' }),
    '#renewal/trial應該解析出page="renewal"、subtab="trial"（Kelvin反映的「劃位試排」分頁）');
  assert(JSON.stringify(sandbox._navParseHash('#renewal/form')) === JSON.stringify({ page: 'renewal', subtab: 'form' }),
    '#renewal/form應該正確解析出subtab="form"');
  assert(JSON.stringify(sandbox._navParseHash('#renewal/不存在的分頁')) === JSON.stringify({ page: 'renewal', subtab: null }),
    '續報作業頁但分頁名稱不是已知的7個分頁之一時，subtab應該視為無效(null)，不能讓畫面切到一個不存在的分頁');
  assert(JSON.stringify(sandbox._navParseHash('#seat/trial')) === JSON.stringify({ page: 'seat', subtab: null }),
    '只有「續報作業」頁才有分頁概念，其他頁面即使hash帶了/xxx，也應該忽略subtab部分');
})();

// ---- Part 2：_navPageAllowed()——要能正確處理「一個功能涵蓋好幾個不同
// 頁面」的情況（"students"這個功能的ni陣列涵蓋students/formal/classmgmt
// 三個不同的G()頁面），不能直接拿頁面名稱當成功能key去查allowed[] ----
(function () {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(extractFn('_navPageAllowed'), sandbox);

  var fakeFeatures = [
    { key: 'dashboard', ni: ['ni-dashboard'] },
    { key: 'students',  ni: ['ni-students', 'ni-formal', 'ni-classmgmt'] },
    { key: 'renewal',   ni: ['ni-renewal'] }
  ];

  assert(sandbox._navPageAllowed('dashboard', { dashboard: true }, fakeFeatures) === true,
    '1對1的功能(dashboard)：有權限時應該回傳true');
  assert(sandbox._navPageAllowed('dashboard', { dashboard: false }, fakeFeatures) === false,
    '1對1的功能(dashboard)：沒有權限時應該回傳false');
  assert(sandbox._navPageAllowed('formal', { students: true }, fakeFeatures) === true,
    '"formal"頁面實際上是被"students"這個功能涵蓋，只要allowed.students是true，formal就應該算允許，即使allowed裡根本沒有"formal"這個key');
  assert(sandbox._navPageAllowed('classmgmt', { students: true }, fakeFeatures) === true,
    '同樣道理，"classmgmt"頁面也是被"students"功能涵蓋，應該算允許');
  assert(sandbox._navPageAllowed('formal', { students: false }, fakeFeatures) === false,
    '"students"功能沒有權限時，"formal"也應該跟著不允許');
  assert(sandbox._navPageAllowed('sysconfig', { dashboard: true, students: true, renewal: true }, fakeFeatures) === false,
    '不在任何已知功能底下的頁面(例如系統設定sysconfig)，應該一律回傳false(不透過hash還原，退回原本預設行為)');
  assert(sandbox._navPageAllowed('nonexistent-page', {}, fakeFeatures) === false,
    '完全查不到的頁面名稱應該回傳false，不應該意外丟出例外');
})();

// ---- Part 3：G()/RVtab()要正確把目前頁面/分頁寫進網址hash（用
// history.replaceState模擬，不應該觸發真正的頁面跳轉/重新整理）----
(function () {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox._hashHistory = [];
  sandbox.history = {
    replaceState: function (state, title, url) {
      var hash = (url || '').replace(/^#/, '');
      sandbox._hashHistory.push(hash);
      sandbox.location.hash = '#' + hash;
    }
  };
  sandbox.location = { hash: '' };
  var els = {};
  function makeEl(extra) { return Object.assign({ style: {}, classList: { add() {}, remove() {} } }, extra || {}); }
  sandbox.document = {
    getElementById: function (id) { if (!els[id]) els[id] = makeEl(); return els[id]; },
    querySelectorAll: function () { return { forEach: function () {} }; }
  };
  // G()/RVinit()/RVtab()實際渲染畫面會用到的一大串周邊函式，這個測試只
  // 驗證hash有沒有被正確寫入，不驗證畫面渲染內容，全部換成no-op
  ['RVinit', 'formalInit', 'cmInit', 'dashInit', '_rvRenderCurrentTab', '_rvTabAutoSync'].forEach(function (fn) {
    sandbox[fn] = function () {};
  });

  vm.createContext(sandbox);
  vm.runInContext(
    extractVar('RV_TAB_NAMES') + '\n' +
    extractFn('_navParseHash') + '\n' +
    extractFn('_navHashSet') + '\n' +
    extractFn('G') + '\n' +
    extractFn('RVtab'),
    sandbox
  );

  sandbox.G('dashboard');
  assert(sandbox.location.hash === '#dashboard', '切到儀表板頁後，網址hash應該變成#dashboard，實際：' + sandbox.location.hash);

  sandbox.G('renewal');
  assert(sandbox.location.hash === '#renewal/form', '切到續報作業頁後，RVinit()本來就會把分頁重設回「續報表單填寫」，hash應該是#renewal/form，實際：' + sandbox.location.hash);

  sandbox.RVtab('trial', els['rv-tab-trial']);
  assert(sandbox.location.hash === '#renewal/trial', 'Kelvin反映的情境：點進「劃位試排」分頁後，hash應該更新成#renewal/trial，這樣重新整理才能還原回這個分頁，實際：' + sandbox.location.hash);

  sandbox.RVtab('wl', els['rv-tab-wl']);
  assert(sandbox.location.hash === '#renewal/wl', '切到另一個分頁(班別候補名單)後，hash也要跟著更新，實際：' + sandbox.location.hash);

  sandbox.G('seat');
  assert(sandbox.location.hash === '#seat', '切到沒有分頁概念的頁面(劃位管理)後，hash應該單純是#seat，不應該殘留之前續報作業分頁的部分');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
