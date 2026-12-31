// Round DW：「手動篩選」分頁上面的數字只算了「重複填單」，沒有把「提早
// 填單」尚待審核的筆數一起算進去，導致明明還有提早填單待處理，上面卻顯示
// 0。另外Kelvin也要求「重複填單」「提早填單」兩個子分頁旁邊要各自顯示自己
// 的筆數。
//
// 修法：新增_rvEarlyPendingCount()(算提早填單「尚待審核」筆數，邏輯跟
// RVearlyRender()內部原本就有的計算一致，抽出來共用)跟_rvDupsBadgesUpdate()
// (集中計算三個徽章：主分頁=重複填單(換班相關)+提早填單尚待審核合計、兩個
// 子分頁各自的徽章)，取代原本RVrenderDups()/RVearlyRender()/Excel上傳成功
// 之後各自分散、算法不一致的徽章設定邏輯。

const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

function extractFn(name) {
  const re = new RegExp('function\\s+' + name + '\\s*\\([^)]*\\)\\s*\\{', 'g');
  let m, lastMatch = null;
  while ((m = re.exec(html)) !== null) { lastMatch = m; }
  if (!lastMatch) throw new Error('function not found: ' + name);
  let i = lastMatch.index + lastMatch[0].length;
  let depth = 1;
  const start = lastMatch.index;
  while (depth > 0 && i < html.length) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}') depth--;
    i++;
  }
  return html.slice(start, i);
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

function makeSandbox() {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.console = console;
  sandbox.JSON = JSON;
  sandbox.Object = Object;

  sandbox._curSeason = '27S1';
  sandbox.RV_RAW = [];
  sandbox.RV_DUPS = [];

  const store = {};
  sandbox.localStorage = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; }
  };

  const els = {};
  function makeEl() { return { textContent: '' }; }
  ['rv-dups-badge', 'rv-dups-subtab-dups-badge', 'rv-dups-subtab-early-badge'].forEach(function (id) {
    els[id] = makeEl();
  });
  sandbox.document = {
    getElementById: function (id) { return Object.prototype.hasOwnProperty.call(els, id) ? els[id] : null; }
  };
  sandbox._els = els;

  const fns = ['_rvStartDtKey', 'RVstuGetStartDt', '_rvNormDt', '_rvIsBeforeStart',
    '_rvEntryKey', '_rvEarlyApprovedKey', '_rvGetEarlyApproved', '_rvSetEarlyApproved',
    '_rvEarlyPendingCount', '_rvDupsBadgesUpdate'];
  const src = fns.map(function (n) { return 'function ' + n + '()' === 'xx' ? '' : extractFn(n); }).join('\n');
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return sandbox;
}

// ── 1) 只有重複填單、沒有設定開始填寫時間：早填筆數應該是0，主分頁徽章=換班相關重複填單數 ──
(function () {
  const sandbox = makeSandbox();
  sandbox.RV_DUPS = [
    { name: '甲', entries: [{ plan: 'change' }, { plan: 'change' }] },
    { name: '乙', entries: [{ plan: 'change' }, { plan: 'same' }] },
    { name: '丙', entries: [{ plan: 'same' }, { plan: 'same' }] } // 純原班重複，不算
  ];
  sandbox._rvDupsBadgesUpdate();
  assert(sandbox._els['rv-dups-badge'].textContent === 2, '沒設定開始填寫時間時，主分頁徽章應該只算換班相關的重複填單(2)，目前是' + sandbox._els['rv-dups-badge'].textContent);
  assert(sandbox._els['rv-dups-subtab-dups-badge'].textContent === 2, '重複填單子分頁徽章應該是2，目前是' + sandbox._els['rv-dups-subtab-dups-badge'].textContent);
  assert(sandbox._els['rv-dups-subtab-early-badge'].textContent === 0, '沒設定開始填寫時間時，提早填單子分頁徽章應該是0，目前是' + sandbox._els['rv-dups-subtab-early-badge'].textContent);
})();

// ── 2) 設定開始填寫時間後，提早填單筆數要正確算進主分頁徽章 ──
(function () {
  const sandbox = makeSandbox();
  sandbox.RVstuSetStartDt = function(){}; // 不需要，直接寫localStorage
  sandbox.localStorage.setItem(sandbox._rvStartDtKey('27S1'), '2026-12-26T13:00:00');
  sandbox.RV_DUPS = [
    { name: '甲', entries: [{ plan: 'change' }, { plan: 'change' }] } // 1筆換班相關重複
  ];
  sandbox.RV_RAW = [
    { name: '早填A', submit: '2026-12-20 10:00:00' }, // 早於開始時間，只有一筆→算提早填單
    { name: '早填B', submit: '2026-12-21 09:00:00' }, // 早於開始時間，只有一筆→算提早填單
    { name: '正常C', submit: '2026-12-27 10:00:00' }, // 開始時間之後，不算
    { name: '甲', submit: '2026-12-20 08:00:00' },     // 跟上面RV_DUPS的「甲」同名，RV_RAW裡有2筆→多筆的重複填單，不算進提早填單
    { name: '甲', submit: '2026-12-28 08:00:00' }
  ];
  sandbox._rvDupsBadgesUpdate();
  assert(sandbox._els['rv-dups-subtab-early-badge'].textContent === 2, '提早填單子分頁徽章應該是2(早填A、早填B)，目前是' + sandbox._els['rv-dups-subtab-early-badge'].textContent);
  assert(sandbox._els['rv-dups-badge'].textContent === 3, '主分頁徽章應該是換班重複(1)+提早填單(2)=3，目前是' + sandbox._els['rv-dups-badge'].textContent);
})();

// ── 3) 已經「納入已填」審核通過的提早填單，不應該再算進尚待審核筆數 ──
(function () {
  const sandbox = makeSandbox();
  sandbox.localStorage.setItem(sandbox._rvStartDtKey('27S1'), '2026-12-26T13:00:00');
  const e = { name: '早填A', submit: '2026-12-20 10:00:00' };
  sandbox.RV_RAW = [e];
  const approved = {}; approved[sandbox._rvEntryKey(e)] = { at: Date.now(), by: 'x' };
  sandbox._rvSetEarlyApproved('27S1', approved);
  assert(sandbox._rvEarlyPendingCount() === 0, '已審核通過的提早填單不應該再算進尚待審核筆數');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
