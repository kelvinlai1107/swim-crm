// Round BS：Kelvin反映兩台電腦用同一個帳號開，都顯示「已同步」，但資料
// 完全不一樣（筆電西屯290筆、桌電西屯204筆）。追出來：_spPush判斷「雲端
// 是不是有這台裝置還不知道的更新」(_spIsRemoteNewer，原本是inline邏輯，
// 這次抽成獨立函式方便測試)只拿savedAt（各裝置自己系統時間產生的ISO
// 字串）比較，如果兩台裝置系統時間沒對齊，筆電比桌電資料多很多，但桌電
// 系統時間比較快（或筆電上次同步時間比較早），桌電推送時就會誤判成
// 「雲端沒有比較新」，直接把比較少筆的舊資料蓋過去，把筆電推上去的完整
// 資料洗掉。
//
// 修法：新增一個不受任何一台裝置系統時間影響的rev序號（每次成功推送就
// 是雲端目前rev+1），跟原本savedAt判斷用「或」疊加——這份測試驗證rev
// 判斷在各種時鐘誤判情境下都能正確擋下衝突，而且不會讓原本savedAt就能
// 正確判斷出的情境失效。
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

// ======== Part 1：_spIsRemoteNewer()——核心衝突判斷邏輯 ========
(function(){
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(extractFn('_spIsRemoteNewer'), sandbox);

  // 沒有雲端資料(第一次使用)：不算衝突
  assert(sandbox._spIsRemoteNewer(null, null, null) === false, '雲端完全沒有資料時，不應該判斷成衝突');

  // ---- 這是Kelvin實際遇到的情境：桌電系統時間比較快，筆電推上去的資料
  //      反而被誤判成「沒有比較新」。如果沒有rev，只看savedAt會誤判 ----
  var laptopPushedSavedAt = '2026-12-29T12:00:00.000Z'; // 筆電今天中午推送(290筆)
  var desktopLastSeenTs = '2026-12-30T08:00:00.000Z';    // 桌電系統時間較快，上次同步記錄的時間比筆電這次推送的savedAt還晚
  var remoteAfterLaptopPush = { savedAt: laptopPushedSavedAt, rev: 5, data: {} }; // 雲端已經是筆電推的這份(rev=5)
  // 桌電上次同步時只看過rev=3的版本，不知道雲端已經有rev=5這個更新版本
  assert(
    sandbox._spIsRemoteNewer(remoteAfterLaptopPush, desktopLastSeenTs, 3) === true,
    '就算桌電系統時間比較快、savedAt比較看起來雲端「沒有比較新」，只要桌電記得的rev(3)比雲端目前的rev(5)還舊，就應該判斷成「雲端有更新」，擋下桌電用舊資料覆蓋的推送'
  );

  // ---- 時鐘沒有問題的一般情境：savedAt判斷本來就能正確抓到衝突，加了
  //      rev判斷不應該讓這個情境失效 ----
  var remoteNewerBySavedAt = { savedAt: '2026-12-30T09:00:00.000Z', rev: null, data: {} }; // 舊格式/還沒有rev欄位的雲端資料
  assert(
    sandbox._spIsRemoteNewer(remoteNewerBySavedAt, '2026-12-30T08:00:00.000Z', null) === true,
    '雲端沒有rev欄位(例如舊資料)時，應該退回用savedAt判斷，savedAt比較新就要算衝突'
  );

  // ---- 這台裝置本來就是最新的，不應該誤判成衝突 ----
  var remoteSameAsLocal = { savedAt: '2026-12-30T08:00:00.000Z', rev: 7, data: {} };
  assert(
    sandbox._spIsRemoteNewer(remoteSameAsLocal, '2026-12-30T08:00:00.000Z', 7) === false,
    '雲端的rev/savedAt都跟這台裝置上次看到的一樣時，不應該判斷成衝突（才能正常推送）'
  );

  // ---- 這台裝置的rev比雲端還新（理論上推送成功後才會發生，不該出現在
  //      推送前的檢查，但防禦性確認不會誤判成衝突）----
  var remoteOlderRev = { savedAt: '2026-12-30T07:00:00.000Z', rev: 2, data: {} };
  assert(
    sandbox._spIsRemoteNewer(remoteOlderRev, '2026-12-30T08:00:00.000Z', 7) === false,
    '這台裝置記得的rev(7)比雲端的rev(2)還新時，不應該判斷成衝突'
  );
})();

// ======== Part 2：_spGetLastSyncRev / _spSetLastSyncRev ========
(function(){
  const sandbox = {};
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox.Storage = { prototype: {} };
  vm.createContext(sandbox);
  // _spSetLastSyncRev內部用_spOrigSetItem.call(localStorage,...)寫入，
  // 這裡直接把它指到原生的localStorage.setItem，效果一樣（都是寫進同一個
  // store），不用額外重現整個SharePoint同步模組的setItem monkeypatch
  sandbox._spOrigSetItem = sandbox.localStorage.setItem;
  sandbox.SP_LAST_SYNC_REV_KEY = 'sp_last_sync_rev';
  vm.runInContext(extractFn('_spGetLastSyncRev') + '\n' + extractFn('_spSetLastSyncRev'), sandbox);

  assert(sandbox._spGetLastSyncRev() === null, '從沒設定過時，_spGetLastSyncRev()應該回傳null');
  sandbox._spSetLastSyncRev(5);
  assert(sandbox._spGetLastSyncRev() === 5, '設定rev=5之後，_spGetLastSyncRev()應該讀回5，實際：' + sandbox._spGetLastSyncRev());
  sandbox._spSetLastSyncRev(12);
  assert(sandbox._spGetLastSyncRev() === 12, '設定rev=12之後，_spGetLastSyncRev()應該讀回12');
  // 非數字輸入不應該寫壞既有的值（防呆）
  sandbox._spSetLastSyncRev('abc');
  assert(sandbox._spGetLastSyncRev() === 12, '傳入非數字的rev不應該覆蓋掉原本存好的值');
  sandbox._spSetLastSyncRev(undefined);
  assert(sandbox._spGetLastSyncRev() === 12, '傳入undefined的rev不應該覆蓋掉原本存好的值');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
