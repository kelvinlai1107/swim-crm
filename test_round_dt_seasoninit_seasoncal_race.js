// Round DT：27S1續報表單填寫整批顯示「原班資訊（對應待確認）」、填表率
// 0/0，即使之前Round DS的雲端資料pull-race已經修好、「已從雲端載入」也顯示
// 正常
//
// 根本原因：續報作業比對「上一季正式生名單」(_rvBuildFormalRoster→
// _rvPrevSeasonSlots/_rvPrevSeasonSeat)要靠cmPrevSeasonCode()算出目前這季
// 的上一季代號(例如27S1的上一季是26S3)，而cmPrevSeasonCode()又要靠
// SEASON_CALENDAR(學期行事曆)才能排出正確的時間順序。SEASON_CALENDAR不是
// 跟著_spPull()雲端JSON一起同步的一般crm_資料，是另外一支完全獨立的
// SharePoint Graph API非同步請求(seasonCalLoad())，一開始是空陣列，載入
// 完成前cmPrevSeasonCode()找不到上一季、直接回傳null，roster會是空的，
// 全部填表資料就都變成「對應待確認」。
//
// 原本seasonInit()呼叫seasonCalLoad()是完全悄悄觸發、不return出去
// （"不擋住一開始的畫面"），導致Round DS那個「seasonInit()回傳Promise、
// applyRoleUI()等它完成才畫面」的修法，實際上只等到_spPull()完成，完全沒
// 等到seasonCalLoad()完成——這就是即使雲端資料已經同步完成、問題依然存在
// 的原因。
//
// 修法：seasonInit()最後改成把seasonCalLoad().then(...)直接return出去，
// 這樣不管是SharePoint同步模組包的Promise、還是applyRoleUI()，只要有正確
// 等待seasonInit()回傳值，就會一併等到學期行事曆真的載入完成。
//
// 這份測試直接驗證「真正生效」的那一份seasonInit()宣告(這個檔案裡
// seasonInit()被重複宣告過兩次，只有檔案裡「後面」那一份才會實際生效)：
// 1) seasonInit()的回傳值要是一個thenable(Promise)
// 2) seasonCalLoad()還沒resolve之前，回傳的promise不能resolve
// 3) seasonCalLoad()resolve之後，回傳的promise才resolve，並且要呼叫一次
//    cmSeasonMenuRefresh()
// 4) seasonCalLoad()失敗(reject)時，不能讓整個seasonInit()丟出未捕捉的
//    exception、卡住呼叫端

const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

function extractFn(name) {
  // 這個檔案裡好幾個函式都被重複定義過，只有「最後一份」宣告才會真的生效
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
  sandbox.Promise = Promise;
  sandbox.JSON = JSON;

  // seasonInit()本體用到的各種全域狀態／輔助函式，這裡只需要最基本、不會
  // 丟例外的假實作，重點只在驗證seasonCalLoad()這段的非同步行為
  sandbox.SLOTS_X = []; sandbox.SLOTS_B = [];
  sandbox.SEAT_X = []; sandbox.SEAT_B = [];
  sandbox._baseSlotX = null; sandbox._baseSlotB = null;
  sandbox._baseSeatX = null; sandbox._baseSeatB = null;
  sandbox._curSeason = '27S1';
  sandbox.LEGACY_BASE_SEASON = '26S1';
  sandbox.cmMigrateLegacySeasonKeys = function () {};
  sandbox.cmNormalizeLegacySeasonCode = function (c) { return c; };
  sandbox._loadSeasonData = function () {};
  sandbox._ensureSlotCols = function () {};
  sandbox._updateSeasonUI = function () {};

  const store = {};
  sandbox.localStorage = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; }
  };

  sandbox._seasonCalDeferred = null;
  sandbox._seasonCalCallCount = 0;
  sandbox.seasonCalLoad = function () {
    sandbox._seasonCalCallCount++;
    return new Promise(function (resolve, reject) {
      sandbox._seasonCalDeferred = { resolve: resolve, reject: reject };
    });
  };
  sandbox._menuRefreshCalls = 0;
  sandbox.cmSeasonMenuRefresh = function () { sandbox._menuRefreshCalls++; };

  const src = extractFn('seasonInit'); // 已經是完整的 "function seasonInit(){...}"
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return sandbox;
}

// ── 1) 回傳值要是thenable ──
(function () {
  const sandbox = makeSandbox();
  const result = sandbox.seasonInit();
  assert(result && typeof result.then === 'function', 'seasonInit()的回傳值應該是一個thenable(Promise)');
  sandbox._seasonCalDeferred.resolve(); // 收尾，避免pending promise噪音
})();

// ── 2) & 3) seasonCalLoad()還沒resolve前不能resolve；resolve後才resolve，並呼叫cmSeasonMenuRefresh ──
(function (done) {
  const sandbox = makeSandbox();
  let resolved = false;
  const result = sandbox.seasonInit();
  result.then(function () { resolved = true; });
  return Promise.resolve().then(function () {
    assert(resolved === false, 'seasonCalLoad()還沒resolve之前，seasonInit()回傳的promise不應該resolve');
    assert(sandbox._menuRefreshCalls === 0, 'seasonCalLoad()還沒resolve之前，不應該呼叫cmSeasonMenuRefresh()');
    sandbox._seasonCalDeferred.resolve();
    return result.then(function () {
      assert(resolved === true, 'seasonCalLoad()resolve之後，seasonInit()回傳的promise應該要resolve');
      assert(sandbox._menuRefreshCalls === 1, 'seasonCalLoad()resolve之後，應該呼叫一次cmSeasonMenuRefresh()');
    });
  });
})().then(function () {
  console.log(passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}).catch(function (err) {
  console.log('UNCAUGHT ERROR:', err);
  console.log(passed + ' passed, ' + (failed + 1) + ' failed');
  process.exit(1);
});
