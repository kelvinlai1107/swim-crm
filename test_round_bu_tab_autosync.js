// Round BU：Kelvin反映切換「續報表單填寫/劃位試排/...」這幾個分頁時，
// 畫面只是重畫本機既有資料，不會主動去抓雲端最新版本。這裡測試新增的
// 「切換分頁時背景悄悄同步一次」機制：_rvTabAutoSync()（節流＋呼叫
// window._spQuietPull）、_rvReloadRawFromStorage()（套用新資料回RV_RAW/
// RV_CHOICES並重建RV_DUPS/RV_WL）、_rvRenderCurrentTab()（只重畫目前分
// 頁，不動分頁顯示狀態），以及RVtab()本身有照正確順序接起這三者。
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

function makeFakeLocalStorage(initial) {
  var store = Object.assign({}, initial || {});
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; }
  };
}

// ======== Part 1：_rvReloadRawFromStorage 正確從localStorage套用新資料 ========
(function () {
  const sandbox = {};
  sandbox.window = sandbox;
  function vmRun(code) { vm.createContext(sandbox); vm.runInContext(code, sandbox); }

  sandbox._curSeason = '27S1';
  sandbox.RV_RAW = [];
  sandbox.RV_CHOICES = {};
  var rebuildDupsCalls = 0, buildWLCalls = 0;
  sandbox.RVrebuildDups = function () { rebuildDupsCalls++; };
  sandbox.RVbuildWL = function () { buildWLCalls++; };
  sandbox.localStorage = makeFakeLocalStorage({
    'crm_rv_raw_27S1': JSON.stringify([{ name: '王小明', hall: '西屯' }]),
    'crm_rv_choices_27S1': JSON.stringify({ foo: 'bar' })
  });

  vmRun(extractFn('_rvReloadRawFromStorage'));
  sandbox._rvReloadRawFromStorage();

  assert(sandbox.RV_RAW.length === 1 && sandbox.RV_RAW[0].name === '王小明', 'Part1: RV_RAW應該套用localStorage裡的新資料');
  assert(sandbox.RV_CHOICES.foo === 'bar', 'Part1: RV_CHOICES應該套用localStorage裡的新資料');
  assert(rebuildDupsCalls === 1, 'Part1: 應該呼叫一次RVrebuildDups重建');
  assert(buildWLCalls === 1, 'Part1: 應該呼叫一次RVbuildWL重建');

  // 季別底下沒有存檔時，RV_RAW要清空，不能維持舊值（跟RVinit()開頭那段同樣的坑）
  sandbox.localStorage = makeFakeLocalStorage({});
  sandbox._rvReloadRawFromStorage();
  assert(sandbox.RV_RAW.length === 0, 'Part1: 沒有存檔時RV_RAW應該清空');
})();

// ======== Part 2：_rvRenderCurrentTab 只依照_rvTab重畫對應分頁，不動分頁顯示狀態 ========
(function () {
  const sandbox = {};
  sandbox.window = sandbox;
  function vmRun(code) { vm.createContext(sandbox); vm.runInContext(code, sandbox); }

  var calls = [];
  sandbox.RVformFillRender = function () { calls.push('form'); };
  sandbox.RVrender = function () { calls.push('wl'); };
  sandbox.RVheat = function () { calls.push('heat'); };
  sandbox.RVdupsSubTab = function (sub) { calls.push('dups:' + sub); };
  sandbox.RVtrialRender = function () { calls.push('trial'); };
  sandbox.RVdeletedRender = function () { calls.push('deleted'); };
  sandbox._rvDupsSubTab = 'all';

  vmRun(extractFn('_rvRenderCurrentTab'));

  ['form', 'wl', 'heat', 'trial', 'deleted'].forEach(function (name) {
    calls.length = 0;
    sandbox._rvTab = name;
    sandbox._rvRenderCurrentTab();
    assert(calls.length === 1 && calls[0] === (name === 'dups' ? 'dups:all' : name), 'Part2: _rvTab=' + name + '時應該只呼叫對應的render函式');
  });

  calls.length = 0;
  sandbox._rvTab = 'dups';
  sandbox._rvRenderCurrentTab();
  assert(calls.length === 1 && calls[0] === 'dups:all', 'Part2: _rvTab=dups時應該帶_rvDupsSubTab呼叫RVdupsSubTab');
})();

// ======== Part 3：_rvTabAutoSync 節流＋成功後重新套用資料並重畫目前分頁 ========
(function () {
  const sandbox = {};
  sandbox.window = sandbox;
  function vmRun(code) { vm.createContext(sandbox); vm.runInContext(code, sandbox); }

  var reloadCalls = 0, renderCalls = 0, quietPullCalls = 0;
  sandbox._rvReloadRawFromStorage = function () { reloadCalls++; };
  sandbox._rvRenderCurrentTab = function () { renderCalls++; };
  sandbox._spQuietPull = function () { quietPullCalls++; return Promise.resolve(); };

  sandbox.RV_TAB_SYNC_MIN_GAP_MS = 3000;
  sandbox._rvLastTabSyncAt = 0;
  vmRun(extractFn('_rvTabAutoSync'));

  return (async function () {
    // 第一次呼叫：應該立刻觸發背景同步
    var p1 = sandbox._rvTabAutoSync();
    assert(quietPullCalls === 1, 'Part3: 第一次呼叫應該觸發window._spQuietPull');
    await p1;
    assert(reloadCalls === 1 && renderCalls === 1, 'Part3: 同步成功後應該重新套用資料並重畫目前分頁');

    // 緊接著馬上再呼叫一次：應該被節流擋下來，不會再打一次
    var p2 = sandbox._rvTabAutoSync();
    assert(quietPullCalls === 1, 'Part3: 短時間內連續呼叫應該被節流，不應該再觸發');
    await p2;
    assert(reloadCalls === 1 && renderCalls === 1, 'Part3: 被節流擋下時不應該重新套用/重畫');

    // 模擬節流時間已經過了：應該可以再次觸發
    sandbox._rvLastTabSyncAt = Date.now() - (sandbox.RV_TAB_SYNC_MIN_GAP_MS + 1000);
    var p3 = sandbox._rvTabAutoSync();
    assert(quietPullCalls === 2, 'Part3: 節流時間過了之後應該可以再次觸發同步');
    await p3;
    assert(reloadCalls === 2 && renderCalls === 2, 'Part3: 再次同步成功後應該再套用一次資料並重畫');

    // _spQuietPull還沒掛上去（同步模組尚未載入）時，不應該報錯，直接略過
    delete sandbox._spQuietPull;
    var threw = false;
    try { sandbox._rvTabAutoSync(); } catch (e) { threw = true; }
    assert(!threw, 'Part3: window._spQuietPull不存在時不應該報錯');
    assert(quietPullCalls === 2, 'Part3: window._spQuietPull不存在時不應該多觸發同步');

    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
  })();
})();
