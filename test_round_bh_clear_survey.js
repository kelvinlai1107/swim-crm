// Round BH：一鍵清空本季問卷回覆（RVclearAllSurveyData）
// Kelvin反映想重新測試候補流程時，希望有一個按鈕可以把本季問卷回覆資料全部
// 清掉（不用靠重新上傳Excel間接覆蓋），連代填續報紀錄也一起清掉。這個測試
// 檔驗證：
// 1) #rv-upload 分頁內有清空按鈕，onclick 呼叫 RVclearAllSurveyData()
// 2) 使用者在 confirm() 按「取消」時，不會清掉任何 localStorage 資料，也不
//    會呼叫 RVinit()
// 3) 使用者確認後，本季(_curSeason)相關的五個 localStorage key 都會被清掉：
//    問卷回覆(crm_rv_raw_)、重複填單選擇(crm_rv_choices_)、刪除紀錄
//    (crm_rv_deleted_)、比對基準(_rv_baseline_)、追蹤紀錄(crm_rv_followup_)
// 4) 確認清空後會呼叫 RVinit() 重新整理畫面，並顯示包含季別的完成訊息
// 5) 不會動到其他季別的資料（只清當前 _curSeason 這一季）
// 6) 2026-12-29新增：Kelvin反映清空後重新整理頁面、資料又回來了——原因是
//    頁面重新整理時會從SharePoint把雲端資料整包拉回來蓋掉本機，但清空動作
//    從來沒有把「已清空」的狀態推回雲端。修正後：清完本機要額外呼叫
//    window._spForceSync() 把清空狀態同步回雲端；同步成功/失敗要顯示不同
//    的完成訊息；找不到 _spForceSync（這台裝置還沒接上同步模組）時要退回
//    原本行為，不要整個報錯
const fs = require('fs');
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

// ── 1) 靜態 HTML：按鈕存在於 #rv-upload 分頁內，onclick 呼叫正確函式 ──
const uploadBlockMatch = /<div id="rv-upload" style="display:none">[\s\S]*?<div id="rv-deleted" style="display:none">/.exec(html);
assert(!!uploadBlockMatch, '#rv-upload 分頁區塊應該存在');
const uploadBlock = uploadBlockMatch ? uploadBlockMatch[0] : '';
assert(uploadBlock.indexOf('onclick="RVclearAllSurveyData()"') >= 0, '#rv-upload 分頁內應該要有呼叫 RVclearAllSurveyData() 的按鈕');
assert(uploadBlock.indexOf('一鍵清空本季問卷回覆') >= 0, '按鈕文字應包含「一鍵清空本季問卷回覆」');
assert(uploadBlock.indexOf('動作無法復原') >= 0, '應該要有「動作無法復原」的提醒文字');

// ── 2) 行為測試：sandbox 模擬 localStorage / confirm / alert / SharePoint同步 ──
const vm = require('vm');
function makeSandbox(season) {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox._curSeason = season;
  const store = {};
  sandbox._store = store;
  const removedKeys = [];
  sandbox._removedKeys = removedKeys;
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { removedKeys.push(k); delete store[k]; }
  };
  sandbox._confirmReturn = true;
  sandbox._confirmArg = null;
  sandbox.confirm = function (m) { sandbox._confirmArg = m; return sandbox._confirmReturn; };
  sandbox._alertArg = null;
  sandbox.alert = function (m) { sandbox._alertArg = m; };
  sandbox._rvInitCalled = 0;
  sandbox.RVinit = function () { sandbox._rvInitCalled++; };
  // 預設沒有接上SharePoint同步模組（舊行為），個別測試要測同步時再自行覆蓋
  sandbox._spForceSyncCalled = 0;
  vm.createContext(sandbox);
  vm.runInContext(extractFn('RVclearAllSurveyData'), sandbox);
  return sandbox;
}

(async () => {

// 取消確認：不應該清掉任何東西，也不呼叫 RVinit()
{
  const sb = makeSandbox('27S1');
  sb._store['crm_rv_raw_27S1'] = '[{"name":"test"}]';
  sb._confirmReturn = false;
  vm.runInContext('RVclearAllSurveyData()', sb);
  assert(sb._removedKeys.length === 0, '按取消時不應該呼叫 localStorage.removeItem');
  assert(sb._rvInitCalled === 0, '按取消時不應該呼叫 RVinit()');
  assert(sb._store['crm_rv_raw_27S1'] === '[{"name":"test"}]', '按取消時原本的問卷資料應該維持不變');
}

// 確認清空（這台裝置還沒接上SharePoint同步模組，_spForceSync不存在）：
// 五個 localStorage key 都要被清掉，且只清當前季別，退回原本的完成訊息
{
  const sb = makeSandbox('27S1');
  sb._store['crm_rv_raw_27S1'] = '[{"name":"許小婷"}]';
  sb._store['crm_rv_choices_27S1'] = '{"許小婷":0}';
  sb._store['crm_rv_deleted_27S1'] = '{"k1":{"at":1}}';
  sb._store['_rv_baseline_27S1'] = '[{"name":"許小婷"}]';
  sb._store['crm_rv_followup_27S1'] = '{"k1":[{"note":"test"}]}';
  // 其他季別的資料不應該被動到
  sb._store['crm_rv_raw_26S3'] = '[{"name":"舊季資料"}]';
  sb._confirmReturn = true;
  vm.runInContext('RVclearAllSurveyData()', sb);

  assert(!('crm_rv_raw_27S1' in sb._store), '確認後應該清掉本季問卷回覆(crm_rv_raw_27S1)');
  assert(!('crm_rv_choices_27S1' in sb._store), '確認後應該清掉本季重複填單選擇(crm_rv_choices_27S1)');
  assert(!('crm_rv_deleted_27S1' in sb._store), '確認後應該清掉本季刪除紀錄(crm_rv_deleted_27S1)');
  assert(!('_rv_baseline_27S1' in sb._store), '確認後應該清掉本季比對基準(_rv_baseline_27S1)');
  assert(!('crm_rv_followup_27S1' in sb._store), '確認後應該清掉本季追蹤紀錄(crm_rv_followup_27S1)');
  assert(sb._store['crm_rv_raw_26S3'] === '[{"name":"舊季資料"}]', '不應該動到其他季別(26S3)的問卷資料');
  assert(sb._rvInitCalled === 1, '確認清空後應該呼叫 RVinit() 重新整理畫面');
  assert(typeof sb._alertArg === 'string' && sb._alertArg.indexOf('27S1') >= 0, '完成訊息應該包含季別名稱');
  assert(typeof sb._confirmArg === 'string' && sb._confirmArg.indexOf('27S1') >= 0 && sb._confirmArg.indexOf('無法復原') >= 0, 'confirm() 的提示文字應該包含季別名稱與無法復原的警語');
}

// ---- 2026-12-29新增：有接上SharePoint同步模組時，清空後要強制推送一次，
//      避免重新整理頁面時雲端舊資料把本機清空後的狀態蓋回去 ----
{
  const sb = makeSandbox('27S1');
  sb._store['crm_rv_raw_27S1'] = '[{"name":"許小婷"}]';
  sb._confirmReturn = true;
  sb._spForceSyncCalled = 0;
  sb._spForceSyncResolve = null;
  sb.window._spForceSync = function () {
    sb._spForceSyncCalled++;
    return new Promise(function (resolve) { sb._spForceSyncResolve = resolve; });
  };
  vm.runInContext('RVclearAllSurveyData()', sb);

  assert(!('crm_rv_raw_27S1' in sb._store), '清空後本機資料應該已經移除');
  assert(sb._spForceSyncCalled === 1, '接上SharePoint同步模組時，清空後應該呼叫一次 window._spForceSync() 把清空狀態推回雲端');
  assert(sb._alertArg === null, '同步結果還沒回來之前，不應該提早顯示完成訊息');

  // 2026-12-31修正：_spPush()/_spForceSync()現在一律回傳{ok,...}結果物件
  // （不再只是單純resolve()，見下面兩個新測試），這裡傳{ok:true}模擬真正
  // 推送成功
  sb._spForceSyncResolve({ok:true});
  await new Promise(r => setTimeout(r, 10));
  assert(typeof sb._alertArg === 'string' && sb._alertArg.indexOf('27S1') >= 0 && sb._alertArg.indexOf('本機與雲端皆已同步') >= 0,
    '推送結果ok:true時，完成訊息應該包含季別，並且明確告知本機與雲端皆已同步');
}

// ---- 2026-12-31新增：_spPush()推送時偵測到雲端有這台裝置還不知道的更新
//      （remoteNewer衝突），原本的設計是把這次推送擋下來，改成把雲端資料
//      拉回來蓋掉本機——這剛好會把「清空」這個本機動作也蓋掉/還原，等於
//      清空沒有真的生效。_spPush()現在會把這個情況回傳成{ok:false,
//      reason:'conflict'}，這裡驗證RVclearAllSurveyData()收到這個結果時，
//      要清楚告知使用者清空其實被還原了，不能顯示成功訊息 ----
{
  const sb = makeSandbox('27S1');
  sb._store['crm_rv_raw_27S1'] = '[{"name":"許小婷"}]';
  sb._confirmReturn = true;
  sb.window._spForceSync = function () { return Promise.resolve({ok:false, reason:'conflict'}); };
  vm.runInContext('RVclearAllSurveyData()', sb);
  await new Promise(r => setTimeout(r, 10));

  assert(!('crm_rv_raw_27S1' in sb._store), '呼叫清空當下，本機該清的key還是會先被清掉（即使之後推送被擋下來）');
  assert(typeof sb._alertArg === 'string', '推送結果是conflict時，還是要顯示一則訊息，不能完全沒反應');
  assert(sb._alertArg.indexOf('本機與雲端皆已同步') < 0, 'conflict時絕對不能顯示「本機與雲端皆已同步」這種誤導的成功訊息（這正是Kelvin反映的bug：跳出成功，重新整理後資料又回來了）');
  assert(sb._alertArg.indexOf('被還原') >= 0 || sb._alertArg.indexOf('重新點一次') >= 0 || sb._alertArg.indexOf('再重新') >= 0,
    'conflict時的訊息要讓使用者知道清空其實被雲端的新版本蓋掉/還原了，需要重新操作一次');
}

// ---- 2026-12-31新增：_spPush()推送時發生一般錯誤（非衝突，例如網路問題），
//      現在會回傳{ok:false, reason:'error', message:...}而不是直接reject
//      ----
{
  const sb = makeSandbox('27S1');
  sb._store['crm_rv_raw_27S1'] = '[{"name":"許小婷"}]';
  sb._confirmReturn = true;
  sb.window._spForceSync = function () { return Promise.resolve({ok:false, reason:'error', message:'network error'}); };
  vm.runInContext('RVclearAllSurveyData()', sb);
  await new Promise(r => setTimeout(r, 10));

  assert(!('crm_rv_raw_27S1' in sb._store), '即使雲端同步失敗，本機還是應該已經清空');
  assert(typeof sb._alertArg === 'string' && sb._alertArg.indexOf('問題') >= 0 && sb._alertArg.indexOf('本機與雲端皆已同步') < 0,
    '一般同步錯誤時應該提醒使用者同步有問題，不能顯示成功訊息');
}

// ---- 同步失敗時，應該改顯示「清了本機但雲端沒同步成功」的提醒訊息，而不是
//      假裝成功、也不能整個報錯 ----
{
  const sb = makeSandbox('27S1');
  sb._store['crm_rv_raw_27S1'] = '[{"name":"許小婷"}]';
  sb._confirmReturn = true;
  sb.window._spForceSync = function () { return Promise.reject(new Error('network error')); };
  vm.runInContext('RVclearAllSurveyData()', sb);
  await new Promise(r => setTimeout(r, 10));

  // 2026-12-31更新：真正的_spPush()現在內部已經把所有失敗狀況都接住、轉成
  // resolve({ok:false,...})，理論上不會再整個reject——這個測試改成驗證
  // RVclearAllSurveyData()保留的保險.catch()分支，萬一真的遇到未預期的
  // reject，也不會讓整個流程卡住沒有任何提示
  assert(!('crm_rv_raw_27S1' in sb._store), '即使雲端同步失敗，本機還是應該已經清空');
  assert(typeof sb._alertArg === 'string' && sb._alertArg.indexOf('問題') >= 0,
    '萬一_spForceSync()整個reject（非預期情況），保險的.catch()分支也要提醒使用者同步有問題');
}

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);

})();
