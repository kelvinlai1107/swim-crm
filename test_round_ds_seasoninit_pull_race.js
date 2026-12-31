// Round DS：重新整理頁面後，續報表單填寫看不到資料，要先切到別的分頁再切
// 回來才會出現
//
// 根本原因：登入成功後，applyRoleUI()會呼叫seasonInit()，這個seasonInit()
// 被SharePoint同步模組包了一層：第一次呼叫會先觸發_spPull()把雲端最新資料
// 拉回來、套用到localStorage，拉完之後才真的呼叫原本的seasonInit()（去讀
// localStorage、填入SLOTS_X/SEAT_X等等）。但這層包裝原本「只是單純觸發
// _spPull()，完全沒有把這個非同步過程return出去」，導致呼叫端(applyRoleUI)
// 呼叫完seasonInit()後，完全不等它拉完資料，就立刻接著用G(_navRestore.page)
// 切到目前頁面(例如「續報表單填寫」)並呼叫RVinit()——這時候localStorage裡
// 還是「拉雲端資料之前」的舊/空資料，所以畫出來的續報表單填寫是空的；之後
// 手動切到別的分頁、再切回來，因為這時_spPull()早就拉完了，才會正確重畫
// 出資料。
//
// 修法：
// 1) SharePoint模組包裝的seasonInit()改成return一個Promise，等_spPull()真
//    的完成(不管是正常拉完、逾時用本機資料繼續、還是拉取失敗)才resolve。
// 2) applyRoleUI()呼叫seasonInit()後，把原本「馬上接著跑」的切換畫面/初始
//    繪圖邏輯，包進一個函式裡，只有在seasonInit()回傳的東西是一個
//    thenable時才等它.then()完再跑；如果不是thenable(例如同步模組還沒載入
//    、seasonInit()維持原本同步行為)，才維持原本「馬上執行」的行為，不會
//    改變這個情境下的既有行為。
//
// 這份測試驗證：
// 1) 第一次呼叫包裝過的seasonInit()，要回傳一個thenable(Promise)
// 2) _spPull()成功後，thenable才resolve，而且這時候原本的seasonInit()(真正
//    讀localStorage、填SLOTS_X/SEAT_X的那個)才被呼叫——呼叫順序要是先
//    _spPull()完成、後真正的seasonInit()
// 3) _spPull()逾時沒回應時(SP_PULL_TIMEOUT_MS)，還是要能正常resolve並呼叫
//    一次真正的seasonInit()(不能卡住)
// 4) 第二次之後呼叫seasonInit()(_spPulledOnce已經是true，例如切換學期時)，
//    要維持原本同步行為：直接呼叫真正的seasonInit()，不再觸發_spPull()，
//    也不應該回傳一個Promise(避免呼叫端誤以為每次都要等)
// 5) applyRoleUI()：seasonInit()回傳thenable時，畫面切換/RVinit()等初始
//    繪圖邏輯必須等它resolve之後才執行，不能在resolve之前就先跑
// 6) applyRoleUI()：seasonInit()回傳的不是thenable(一般物件/undefined)時，
//    必須維持原本「呼叫完立刻執行」的同步行為，不能被新邏輯耽誤

const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

function extractFn(name) {
  // 這個檔案裡好幾個函式(包含applyRoleUI)都被重複定義過，JS的function
  // hoisting規則下只有「最後一份」宣告才會真的生效，所以這裡要找最後一個
  // 符合的宣告，不能只抓第一個符合的(那份可能是已經不會執行到的舊版本)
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

// 擷取「登入後、第一次 seasonInit()...」那個 if(typeof seasonInit === 'function'){ ... } 區塊
function extractSeasonInitWrapperBlock() {
  const marker = "if(typeof seasonInit === 'function'){";
  const idx = html.indexOf(marker);
  if (idx < 0) throw new Error('seasonInit wrapper block not found');
  let i = idx + marker.length;
  let depth = 1;
  while (depth > 0 && i < html.length) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}') depth--;
    i++;
  }
  // 回傳區塊「內容」（不含外層的 if(...){ 跟最後的 } ），這樣可以直接在
  // sandbox 裡當作頂層陳述式執行，把 seasonInit 變數重新賦值
  return html.slice(idx + marker.length, i - 1);
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

function makeSandbox() {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.console = console;
  sandbox.Promise = Promise;
  sandbox.setTimeout = setTimeout;
  sandbox.clearTimeout = clearTimeout;

  sandbox._callLog = [];
  sandbox._spPulledOnce = false;
  sandbox.SP_PULL_TIMEOUT_MS = 30;

  sandbox._pullDeferred = null;
  sandbox._pullCallCount = 0;
  sandbox._spPull = function () {
    sandbox._pullCallCount++;
    return new Promise(function (resolve, reject) {
      sandbox._pullDeferred = { resolve: resolve, reject: reject };
    });
  };

  sandbox._realSeasonInitCalls = 0;
  sandbox.seasonInit = function () {
    sandbox._realSeasonInitCalls++;
    sandbox._callLog.push('realSeasonInit');
  };

  const src = extractSeasonInitWrapperBlock();
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return sandbox;
}

// ── 1) 第一次呼叫要回傳 thenable ──
(function () {
  const sandbox = makeSandbox();
  const result = sandbox.seasonInit();
  assert(result && typeof result.then === 'function', '第一次呼叫 seasonInit() 應該回傳一個 thenable(Promise)');
  sandbox._pullDeferred.resolve(); // 收尾，避免未處理的 pending promise 噪音
})();

// ── 2) _spPull()成功後才resolve，而且呼叫順序正確(先_spPull完成、後真正seasonInit) ──
(function (done) {
  const sandbox = makeSandbox();
  const result = sandbox.seasonInit();
  assert(sandbox._realSeasonInitCalls === 0, '_spPull()還沒resolve之前，真正的seasonInit()不應該被呼叫');
  sandbox._callLog.push('aboutToResolvePull');
  sandbox._pullDeferred.resolve();
  return result.then(function () {
    assert(sandbox._realSeasonInitCalls === 1, '_spPull()完成後，真正的seasonInit()應該被呼叫一次');
    assert(
      sandbox._callLog.indexOf('aboutToResolvePull') < sandbox._callLog.indexOf('realSeasonInit'),
      '呼叫順序應該是先_spPull()完成、後真正的seasonInit()'
    );
  });
})();

// ── 3) _spPull()逾時也要能resolve並呼叫一次真正的seasonInit() ──
function testTimeoutFallback() {
  const sandbox = makeSandbox();
  sandbox.SP_PULL_TIMEOUT_MS = 20; // 故意設很短，_spPull()故意不resolve，逼它走逾時路徑
  const result = sandbox.seasonInit();
  return result.then(function () {
    assert(sandbox._realSeasonInitCalls === 1, '_spPull()逾時時，應該透過逾時機制呼叫一次真正的seasonInit()');
  });
}

// ── 4) 第二次呼叫(_spPulledOnce已經true)要維持原本同步行為，不觸發_spPull()，不回傳Promise ──
(function () {
  const sandbox = makeSandbox();
  sandbox._spPulledOnce = true;
  const pullCallsBefore = sandbox._pullCallCount;
  const result = sandbox.seasonInit();
  assert(sandbox._pullCallCount === pullCallsBefore, '_spPulledOnce已經是true時，不應該再觸發_spPull()');
  assert(sandbox._realSeasonInitCalls === 1, '應該直接同步呼叫一次真正的seasonInit()');
  assert(!(result && typeof result.then === 'function'), '_spPulledOnce已經是true時，不應該回傳一個thenable');
})();

// ── 5) & 6) applyRoleUI()：thenable時要等resolve才跑畫面切換，非thenable時要立刻跑 ──
function makeApplyRoleUISandbox(seasonInitImpl) {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.console = console;
  sandbox.Promise = Promise;

  sandbox._els = {};
  function makeEl(extra) { return Object.assign({ style: {}, classList: { add: function () {}, remove: function () {} } }, extra || {}); }
  ['msal-loading', 'msal-login-screen', 'u-role-label', 'ni-sysconfig'].forEach(function (id) {
    sandbox._els[id] = makeEl();
  });
  sandbox.document = {
    querySelector: function (sel) {
      if (sel === '.app') return { classList: { add: function () {} } };
      if (sel === '.user-chip') return null; // 第一次呼叫
      if (sel === '.av') return makeEl({ textContent: '' });
      if (sel === '.u-area span') return makeEl({ textContent: '' });
      if (sel === '.u-area') return { appendChild: function () {} };
      return null;
    },
    querySelectorAll: function () { return []; },
    getElementById: function (id) { return sandbox._els[id] || makeEl(); },
    createElement: function () { return makeEl({ appendChild: function () {} }); }
  };

  sandbox.PERM_ROLES = { admin: { features: ['renewal'], manage: true, label: 'Admin' } };
  sandbox.PERM_FEATURES = [{ key: 'renewal', ni: [] }];
  sandbox._navParseHash = function () { return { page: null, subtab: null }; };
  sandbox._navPageAllowed = function () { return true; };
  sandbox.location = { hash: '' };

  sandbox._gCalls = [];
  sandbox.G = function (page) { sandbox._gCalls.push(page); };

  sandbox.seasonInit = seasonInitImpl;

  const src = extractFn('applyRoleUI');
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return sandbox;
}

function testApplyRoleUIWaitsForThenable() {
  let resolvePull;
  const pending = new Promise(function (res) { resolvePull = res; });
  const sandbox = makeApplyRoleUISandbox(function () { return pending; });
  sandbox.applyRoleUI('admin', 'kelvin@x.com', 'Kelvin');
  assert(sandbox._gCalls.length === 0, 'seasonInit()回傳pending的thenable時，resolve之前不應該呼叫G()切換畫面');
  resolvePull();
  return pending.then(function () {
    // 讓 .then() 排進的後續微任務也跑完
    return Promise.resolve();
  }).then(function () {
    assert(sandbox._gCalls.length === 1, 'thenable resolve之後，應該呼叫一次G()切換畫面');
  });
}

(function () {
  const sandbox = makeApplyRoleUISandbox(function () { return undefined; });
  sandbox.applyRoleUI('admin', 'kelvin@x.com', 'Kelvin');
  assert(sandbox._gCalls.length === 1, 'seasonInit()回傳非thenable(undefined)時，應該立刻同步呼叫G()切換畫面，維持原本行為');
})();

Promise.all([
  (function () {
    const sandbox = makeSandbox();
    const result = sandbox.seasonInit();
    assert(sandbox._realSeasonInitCalls === 0, '_spPull()還沒resolve之前，真正的seasonInit()不應該被呼叫');
    sandbox._callLog.push('aboutToResolvePull');
    sandbox._pullDeferred.resolve();
    return result.then(function () {
      assert(sandbox._realSeasonInitCalls === 1, '_spPull()完成後，真正的seasonInit()應該被呼叫一次');
      assert(
        sandbox._callLog.indexOf('aboutToResolvePull') < sandbox._callLog.indexOf('realSeasonInit'),
        '呼叫順序應該是先_spPull()完成、後真正的seasonInit()'
      );
    });
  })(),
  testTimeoutFallback(),
  testApplyRoleUIWaitsForThenable()
]).then(function () {
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}).catch(function (err) {
  console.log('UNCAUGHT ERROR:', err);
  console.log(passed + ' passed, ' + (failed + 1) + ' failed');
  process.exit(1);
});
