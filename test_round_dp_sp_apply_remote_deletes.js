// Round DP：_spApplyRemoteData() 套用雲端資料時，要把本機多出來、雲端已經
// 沒有的 crm_ 開頭 key 一併刪掉
//
// 背景：Kelvin在26S3遇到「一鍵清空本季問卷回覆」明明自己這台裝置清空並
// 同步成功了，過一陣子重新整理，資料卻又跑回來——追出來是另一位同事
// (Elly)的瀏覽器分頁，本機還留著26S3清空前的舊crm_rv_raw_26S3(810筆)，
// 她那邊背景自動同步隨便一次(哪怕完全不碰26S3)，_spPush()都會把「她本機
// 現在所有crm_開頭的資料」整包推上雲端，把Kelvin剛做的清空蓋掉。
//
// 根本原因：_spApplyRemoteData()套用雲端資料到本機時，原本只會把雲端「有
// 的」key寫進本機，雲端已經刪掉(本機原本有、這次雲端快照裡沒有)的key，完
// 全不會被清掉——導致任何一台裝置只要本機還留著舊資料，遲早會在下次推送
// 時把它复活。
//
// 修法：_spApplyRemoteData()套用完雲端有的key之後，額外掃一次本機目前
// crm_開頭的key，凡是這次雲端完整快照裡沒有的，一律從本機刪掉，讓刪除/
// 清空動作能透過一般背景同步正確傳播到其他裝置。
//
// 這份測試驗證：
// 1) 雲端有的key正常套用(新增/覆蓋)到本機
// 2) 本機原本有、但這次雲端快照沒有的crm_開頭key會被刪掉
// 3) 非crm_開頭的本機key(例如sp_sync_cfg等設定值)不會被動到，即使雲端
//    快照裡沒有
// 4) _spApplyingRemote旗標在套用過程中要是true，套用完要恢復false(避免
//    套用雲端資料的過程被本機的setItem監聽誤判成使用者編輯、觸發不必要
//    的背景推送)
// 5) 傳入 null/非物件 時維持原本的「什麼都不做」行為，不應該出錯、也不應
//    該清掉任何本機資料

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

function makeLocalStorage(initial) {
  const store = Object.assign({}, initial || {});
  return {
    _store: store,
    get length() { return Object.keys(store).length; },
    key: function (i) { return Object.keys(store)[i]; },
    getItem: function (k) { return (k in store) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; }
  };
}

function makeSandbox(initialStore) {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.localStorage = makeLocalStorage(initialStore);
  sandbox._spApplyingRemote = false;
  sandbox._spOrigSetItem = function (key, value) { this.setItem(key, value); };
  sandbox.console = console;
  const src = extractFn('_spApplyRemoteData');
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return sandbox;
}

// ── 1) 雲端有的key正常套用(新增/覆蓋) ──
(function () {
  const sandbox = makeSandbox({ 'crm_rv_raw_27S1': '["old"]' });
  sandbox._spApplyRemoteData({ 'crm_rv_raw_27S1': '["new1","new2"]', 'crm_seat_x_27S1': '[]' });
  assert(sandbox.localStorage.getItem('crm_rv_raw_27S1') === '["new1","new2"]', '雲端有的key應該覆蓋本機');
  assert(sandbox.localStorage.getItem('crm_seat_x_27S1') === '[]', '雲端新增的key應該寫進本機');
})();

// ── 2) 本機多出來、雲端沒有的crm_ key應該被刪掉 ──
(function () {
  const sandbox = makeSandbox({
    'crm_rv_raw_26S3': '[1,2,3]',   // 本機還留著清空前的舊資料
    'crm_rv_choices_26S3': '{}',
    'crm_seat_x_26S3': '[]'         // 這個雲端快照裡還有，應該保留
  });
  sandbox._spApplyRemoteData({ 'crm_seat_x_26S3': '[]' }); // 雲端完整快照：rv_raw/choices已經被清空刪掉了
  assert(sandbox.localStorage.getItem('crm_rv_raw_26S3') === null, '雲端已經刪掉的crm_rv_raw_26S3應該從本機移除');
  assert(sandbox.localStorage.getItem('crm_rv_choices_26S3') === null, '雲端已經刪掉的crm_rv_choices_26S3應該從本機移除');
  assert(sandbox.localStorage.getItem('crm_seat_x_26S3') === '[]', '雲端快照裡還有的key應該維持存在');
})();

// ── 3) 非crm_開頭的本機key不應該被動到 ──
(function () {
  const sandbox = makeSandbox({
    'crm_rv_raw_26S3': '[1,2,3]',
    'sp_sync_cfg': '{"site":"x"}',
    'sp_last_sync_ts': '12345'
  });
  sandbox._spApplyRemoteData({}); // 雲端完整快照是空的（例如全部被清空）
  assert(sandbox.localStorage.getItem('crm_rv_raw_26S3') === null, 'crm_開頭的key應該被清掉');
  assert(sandbox.localStorage.getItem('sp_sync_cfg') === '{"site":"x"}', '非crm_開頭的設定值不應該被動到');
  assert(sandbox.localStorage.getItem('sp_last_sync_ts') === '12345', '非crm_開頭的同步時間戳記不應該被動到');
})();

// ── 4) _spApplyingRemote旗標應該正確設置跟恢復 ──
(function () {
  const sandbox = makeSandbox({ 'crm_rv_raw_26S3': '[1]' });
  let flagDuringSet = null;
  const origSetItem = sandbox._spOrigSetItem;
  sandbox._spOrigSetItem = function (k, v) { flagDuringSet = sandbox._spApplyingRemote; origSetItem.call(this, k, v); };
  assert(sandbox._spApplyingRemote === false, '執行前旗標應該是 false');
  sandbox._spApplyRemoteData({ 'crm_rv_raw_26S3': '[9]' });
  assert(flagDuringSet === true, '套用雲端資料過程中旗標應該是 true');
  assert(sandbox._spApplyingRemote === false, '套用完之後旗標應該恢復 false');
})();

// ── 5) 傳入 null / 非物件 時維持原本行為，不應該清掉任何本機資料 ──
(function () {
  const sandbox = makeSandbox({ 'crm_rv_raw_26S3': '[1,2,3]', 'crm_seat_x_26S3': '[]' });
  let threw = false;
  try {
    sandbox._spApplyRemoteData(null);
    sandbox._spApplyRemoteData(undefined);
    sandbox._spApplyRemoteData('not an object');
  } catch (e) { threw = true; }
  assert(!threw, 'null/非物件不應該丟出例外');
  assert(sandbox.localStorage.getItem('crm_rv_raw_26S3') === '[1,2,3]', 'null時不應該清掉任何本機資料');
  assert(sandbox.localStorage.getItem('crm_seat_x_26S3') === '[]', 'null時不應該清掉任何本機資料(第二筆)');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
