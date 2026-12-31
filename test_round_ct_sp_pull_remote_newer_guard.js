// Round CT：Kelvin反映在續報表單填寫編輯代填學員按「儲存」後，畫面顯示
// 「☁ 同步中…」的時候切去劃位試排分頁，過一陣子切回續報表單填寫，剛剛
// 代填的紀錄整個不見了。
//
// 追出來的根本原因：切換分頁會觸發_rvTabAutoSync()在背景悄悄呼叫
// _spQuietPull()（也就是_spPull(false,false)）去拉一次雲端資料；而「儲存」
// 當下RVstuEditSave()除了把資料寫進localStorage，還會呼叫_spForceSync()
// （也就是_spPush(true)）立刻把本機資料推上雲端——這兩個動作幾乎同時發生。
// 如果切換分頁觸發的_spPull()的GET請求，剛好搶在_spPush()的PUT請求真正
// 送達雲端「之前」就先完成，這次拉回來的會是「這次編輯之前」的舊版本。
// _spPull()原本完全沒有檢查拉回來的資料到底是不是真的比雲端上次同步時
// 新，就無條件套用覆蓋本機localStorage，於是把剛剛存檔、還在上傳中、
// 還沒真的送達雲端的最新編輯整個蓋掉。
//
// 修法：比照_spPush()推送前本來就有的_spIsRemoteNewer()檢查，_spPull()
// 拉回資料後一樣要先判斷「雲端版本是不是真的比這台裝置記得的版本新」，
// 不是真的比較新（只是剛好追上這台裝置自己稍早已經送出去、或正在送出
// 中的舊版本）就什麼都不做，不要覆蓋本機目前的資料。
//
// 這份測試驗證：
// 1) 雲端版本「確實比較新」(cross-device情境，例如另一間分館的門市老師
//    也在用同一份雲端資料，確實有更新)時，_spPull()要正常套用覆蓋——
//    這是這個同步機制存在的本意，不能因為加了保護就連這個情境也擋掉。
// 2) 雲端版本「不是真的比較新」(就是Kelvin遇到的race condition：拉回來
//    的剛好等於/舊於這台裝置上次記得的版本)時，_spPull()不應該覆蓋本機
//    資料，也不應該更新lastSyncTs/lastSyncRev。
// 3) 第一次同步（這台裝置完全沒有lastSyncRev/lastSyncTs基準）時，不管
//    雲端有什麼資料都要能正常套用，不能被新加的保護擋住。
// 4) 雲端目前沒有任何資料（全新環境，GET回傳null）時，維持原本行為
//    （用本機資料建立），不應該因為新的判斷而出錯。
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

function makeSandbox(opts) {
  opts = opts || {};
  const sandbox = {};
  sandbox.window = sandbox;
  const store = {};
  // 先把這台裝置「上次同步記得的版本」準備好（模擬已經用過一陣子的裝置，
  // 不是第一次同步），除非測試自己要驗證「第一次同步」情境
  if (opts.lastSyncTs !== undefined) store['sp_last_sync_ts'] = opts.lastSyncTs;
  if (opts.lastSyncRev !== undefined) store['sp_last_sync_rev'] = String(opts.lastSyncRev);
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; },
    key: (i) => Object.keys(store)[i],
    get length() { return Object.keys(store).length; }
  };
  sandbox._store = store;
  sandbox._spOrigSetItem = sandbox.localStorage.setItem;
  sandbox._spApplyingRemote = false;
  sandbox.SP_LAST_SYNC_KEY = 'sp_last_sync_ts';
  sandbox.SP_LAST_SYNC_REV_KEY = 'sp_last_sync_rev';

  // ── 把_spPull()真正會用到、但跟「拉回資料後該不該覆蓋本機」這個驗證
  // 重點無關的外部相依（Graph API/權限/UI狀態文字）都換成假的，只留下
  // 這次要驗證的真正邏輯：_spIsRemoteNewer判斷 + _spApplyRemoteData套用
  sandbox._spSetStatus = function (text) { sandbox._lastStatus = text; };
  sandbox._spGetConfig = function () { return {}; };
  sandbox._spGetToken = function () { return Promise.resolve('fake-token'); };
  sandbox._spResolveDrive = function () { return Promise.resolve(); };
  sandbox._spItemUrl = function () { return 'https://fake/graph/item'; };
  // 這次GET請求（切分頁觸發的背景拉取）回傳的雲端資料，由每個測試情境自
  // 己決定內容，模擬race condition情境下「PUT還沒送達、GET先完成」拿到
  // 的是舊版本
  sandbox._fakeGetResponse = opts.fakeGetResponse;
  sandbox._spGraphFetch = function () {
    return Promise.resolve({ json: function () { return Promise.resolve(sandbox._fakeGetResponse); } });
  };
  sandbox.window.location = { reload: function () { sandbox._reloaded = true; } };
  sandbox.console = { error: function () {}, warn: function () {} };

  vm.createContext(sandbox);
  vm.runInContext(
    extractFn('_spIsRemoteNewer') + '\n' +
    extractFn('_spGetLastSyncTs') + '\n' +
    extractFn('_spSetLastSyncTs') + '\n' +
    extractFn('_spGetLastSyncRev') + '\n' +
    extractFn('_spSetLastSyncRev') + '\n' +
    extractFn('_spApplyRemoteData') + '\n' +
    extractFn('_spPull'),
    sandbox
  );
  return sandbox;
}

// ---- 情境1：雲端版本確實比較新（cross-device，例如北屯館的門市老師也
// 在用同一份雲端資料，確實已經有更新）——這個保護不能連這個正常情境都擋掉 ----
(async function () {
  const sandbox = makeSandbox({
    lastSyncTs: '2026-12-30T08:00:00.000Z',
    lastSyncRev: 5,
    fakeGetResponse: {
      savedAt: '2026-12-30T09:00:00.000Z',
      rev: 6, // 比這台裝置記得的5還新
      data: { 'crm_rv_raw_27S1': '[{"name":"北屯館老師新增的學員"}]' }
    }
  });
  await sandbox._spPull(false, false);
  assert(sandbox._store['crm_rv_raw_27S1'] === '[{"name":"北屯館老師新增的學員"}]',
    '雲端版本確實比較新時，應該正常套用覆蓋本機資料（這是同步機制存在的本意，不能被新加的保護擋掉）');
  assert(sandbox._spGetLastSyncRev() === 6, '套用之後，這台裝置記得的rev應該更新成雲端最新的6');
  assert(sandbox._spGetLastSyncTs() === '2026-12-30T09:00:00.000Z', '套用之後，這台裝置記得的savedAt也應該更新');
})();

// ---- 情境2（Kelvin實際遇到的race condition）：儲存後觸發的強制推送
// (PUT)還沒真的送達雲端，這時候切分頁觸發的背景拉取(GET)剛好先完成，
// 拉回來的是「這次編輯之前」的舊版本（rev/savedAt都還停在這台裝置上次
// 同步記得的版本，沒有變新）——這種情況不應該覆蓋本機剛做的編輯 ----
(async function () {
  const sandbox = makeSandbox({
    lastSyncTs: '2026-12-30T08:00:00.000Z',
    lastSyncRev: 5,
    fakeGetResponse: {
      savedAt: '2026-12-30T08:00:00.000Z', // 跟上次同步記得的一樣，不是比較新
      rev: 5, // 跟上次同步記得的一樣，不是比較新（PUT還沒讓它變成6）
      data: { 'crm_rv_raw_27S1': '[{"name":"這是存檔前的舊版本，不應該蓋過本機剛做的編輯"}]' }
    }
  });
  // 模擬本機剛剛存檔、已經寫進localStorage、但雲端PUT還在路上的最新資料
  sandbox._store['crm_rv_raw_27S1'] = '[{"name":"剛剛代填續報的學員"}]';
  await sandbox._spPull(false, false);
  assert(sandbox._store['crm_rv_raw_27S1'] === '[{"name":"剛剛代填續報的學員"}]',
    '雲端版本不是真的比較新(只是剛好追上這台裝置自己稍早的版本、PUT還在路上)時，不應該覆蓋本機剛做的編輯，這是Kelvin回報的bug：' + sandbox._store['crm_rv_raw_27S1']);
  assert(sandbox._spGetLastSyncRev() === 5, '沒有真的套用覆蓋時，不應該去更動這台裝置記得的lastSyncRev');
  assert(sandbox._spGetLastSyncTs() === '2026-12-30T08:00:00.000Z', '沒有真的套用覆蓋時，不應該去更動這台裝置記得的lastSyncTs');
})();

// ---- 情境3：第一次同步（這台裝置完全沒有lastSyncRev/lastSyncTs基準），
// 不管雲端有什麼資料都要能正常套用，不能被新加的保護擋住 ----
(async function () {
  const sandbox = makeSandbox({
    fakeGetResponse: {
      savedAt: '2026-12-30T09:00:00.000Z',
      rev: 1,
      data: { 'crm_rv_raw_27S1': '[{"name":"雲端既有資料"}]' }
    }
  });
  await sandbox._spPull(false, false);
  assert(sandbox._store['crm_rv_raw_27S1'] === '[{"name":"雲端既有資料"}]',
    '第一次同步、這台裝置完全沒有基準版本時，應該正常套用雲端資料，不能被新加的保護擋住');
})();

// ---- 情境4：雲端目前沒有任何資料（全新環境，GET回傳null），維持原本
// 行為，不應該因為新的判斷而出錯或誤動作 ----
(async function () {
  const sandbox = makeSandbox({
    lastSyncTs: undefined,
    lastSyncRev: undefined,
    fakeGetResponse: null
  });
  await sandbox._spPull(false, false);
  assert(sandbox._lastStatus && sandbox._lastStatus.indexOf('尚無雲端資料') >= 0,
    '雲端完全沒有資料時，應該維持原本「尚無雲端資料，將以本機資料建立」的提示，實際：' + sandbox._lastStatus);
})();

setTimeout(function () {
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
}, 50);
