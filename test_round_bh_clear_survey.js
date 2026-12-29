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

// ── 2) 行為測試：sandbox 模擬 localStorage / confirm / alert ──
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
  vm.createContext(sandbox);
  vm.runInContext(extractFn('RVclearAllSurveyData'), sandbox);
  return sandbox;
}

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

// 確認清空：五個 localStorage key 都要被清掉，且只清當前季別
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

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
