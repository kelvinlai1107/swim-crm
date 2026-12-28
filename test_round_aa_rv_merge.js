// Round AA：修正 2026-12-28 的資料遺失事故——瀏覽器分頁開著很久、期間
// Webhook 自動匯入新問卷回覆，之後在分頁按「儲存」整包蓋掉雲端的問題。
// 測試 _rvMergeRaw()（三方合併的純函式邏輯）跟 _rvSaveRaw()（實際儲存流程，
// 含跟雲端讀取/合併/寫回的串接）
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
function names(arr) { return arr.map(e => e.name).sort().join(','); }

const sandbox = {};
sandbox.window = sandbox;
const store = {};
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; }
};
sandbox.console = console;
sandbox._curSeason = '27S1';

const code =
  extractFn('_rvEntryKey') + '\n' +
  extractFn('_rvBaselineKey') + '\n' +
  extractFn('_rvGetBaseline') + '\n' +
  extractFn('_rvSetBaseline') + '\n' +
  extractFn('_rvTombstoneKey') + '\n' +
  extractFn('_rvGetTombstones') + '\n' +
  extractFn('_rvSetTombstones') + '\n' +
  extractFn('_rvMergeTombstones') + '\n' +
  extractFn('_rvTombstoneAt') + '\n' +
  extractFn('_rvMarkDeleted') + '\n' +
  extractFn('_rvMergeRaw') + '\n' +
  extractFn('_rvSaveRaw') + '\n';
vm.createContext(sandbox);
vm.runInContext(code, sandbox);

function mk(name, submit) { return { name: name, hall: '北屯', plan: 'same', submit: submit, fallback: '', cur_cls: '', wls: [] }; }

// ---- _rvMergeRaw 純函式測試 ----

// Case 1：事故重現——baseline 是分頁載入當下的舊資料；分頁這段時間沒人動它，
// 雲端這段時間被 Webhook 加了兩筆新的（許樂宣、葉瑄昀）；本機只是改了某一筆
// 跟新資料無關的欄位。合併後，兩筆新資料都要補進來，不能被蓋掉。
{
  const baseline = [mk('kkvtest', '2026-12-28 15:42:26'), mk('吳致擎', '2026-12-28 15:19:33')];
  const localCur = [mk('kkvtest', '2026-12-28 15:42:26'), mk('吳致擎', '2026-12-28 15:19:33')]; // 使用者在這個分頁編輯了某一筆（內容變了，但名單沒變）
  localCur[1].plan = 'change'; // 模擬使用者剛做的編輯
  const remoteCur = [
    mk('kkvtest', '2026-12-28 15:42:26'),
    mk('吳致擎', '2026-12-28 15:19:33'),
    mk('許樂宣', '2026-12-28 15:49:58'),
    mk('葉瑄昀', '2026-12-28 16:08:52')
  ];
  const r = sandbox._rvMergeRaw(baseline, localCur, remoteCur);
  assert(names(r.merged) === 'kkvtest,吳致擎,葉瑄昀,許樂宣', 'Case1: 合併後應包含本機編輯過的資料＋雲端新增的兩筆');
  assert(r.merged.find(e => e.name === '吳致擎').plan === 'change', 'Case1: 本機剛做的編輯要保留，不能被雲端舊版本蓋回去');
  assert(names(r.addedFromRemote) === '葉瑄昀,許樂宣', 'Case1: 應該回報這兩筆是從雲端補進來的');
}

// Case 2：使用者在這個分頁刪除一筆資料；雲端還沒同步到這個刪除（還留著舊版本）。
// 合併後，這筆不應該被雲端的舊版本復活。
{
  const baseline = [mk('王小明', '2026-12-20 10:00:00'), mk('陳小華', '2026-12-21 10:00:00')];
  const localCur = [mk('陳小華', '2026-12-21 10:00:00')]; // 王小明剛被這個分頁刪掉
  const remoteCur = [mk('王小明', '2026-12-20 10:00:00'), mk('陳小華', '2026-12-21 10:00:00')]; // 雲端還沒同步到這次刪除
  const r = sandbox._rvMergeRaw(baseline, localCur, remoteCur);
  assert(names(r.merged) === '陳小華', 'Case2: 剛刪除的那筆不應該因為雲端還留著舊版本就復活');
  assert(r.addedFromRemote.length === 0, 'Case2: 不應該誤判成有新資料要補進來');
}

// Case 3：同時發生——這個分頁刪了一筆、雲端也新增了一筆，兩件事要同時正確處理
{
  const baseline = [mk('王小明', '2026-12-20 10:00:00')];
  const localCur = []; // 王小明被刪了
  const remoteCur = [mk('王小明', '2026-12-20 10:00:00'), mk('新同學', '2026-12-28 17:00:00')]; // 雲端新增了新同學，但還沒同步到王小明被刪
  const r = sandbox._rvMergeRaw(baseline, localCur, remoteCur);
  assert(names(r.merged) === '新同學', 'Case3: 王小明不復活、新同學要補進來，兩件事互不影響');
}

// Case 4：沒有 baseline（這個分頁從來沒確定同步過，例如剛開啟就有人手動改 localStorage）
// 這種情況下，保守地把雲端有、本機沒有的都視為「可能是新資料」補進來，不假設任何東西被刪除過
{
  const localCur = [mk('A', '2026-12-01 00:00:00')];
  const remoteCur = [mk('A', '2026-12-01 00:00:00'), mk('B', '2026-12-02 00:00:00')];
  const r = sandbox._rvMergeRaw(null, localCur, remoteCur);
  assert(names(r.merged) === 'A,B', 'Case4: 沒有基準時，雲端多出來的也要補進來（保守，不當作已刪除）');
}

// ---- _rvSaveRaw() 串接測試（含跟「雲端」互動的流程）----

function setupSaveRawTest(remoteData, accountLoggedIn) {
  store['crm_rv_raw_27S1'] = undefined;
  Object.keys(store).forEach(k => delete store[k]);
  sandbox.RV_RAW = [];
  const renderCalls = { stu: 0, trial: 0, dups: 0, match: 0 };
  sandbox.RVrebuildDups = () => {};
  sandbox.RVbuildWL = () => {};
  sandbox.RVstuRender = () => { renderCalls.stu++; };
  sandbox.RVrender = () => { renderCalls.trial++; };
  sandbox.RVrenderDups = () => { renderCalls.dups++; };
  sandbox.RVstuMatchRender = () => { renderCalls.match++; };
  sandbox.window._spFetchRemoteKey = function (key) {
    if (!accountLoggedIn) return Promise.resolve(null);
    if (key !== 'crm_rv_raw_27S1') return Promise.resolve(null);
    return Promise.resolve(JSON.stringify(remoteData));
  };
  return renderCalls;
}

// Case 5：分頁開著很久後做一次無關的編輯存檔，雲端已經有 Webhook 新增的資料，
// 存檔後 localStorage、記憶體 RV_RAW 都要含有新資料，而且畫面要刷新
return (async () => {
  {
    sandbox._rvSetBaseline('27S1', [mk('kkvtest', '2026-12-28 15:42:26')]);
    const renderCalls = setupSaveRawTest(
      [mk('kkvtest', '2026-12-28 15:42:26'), mk('許樂宣', '2026-12-28 15:49:58'), mk('葉瑄昀', '2026-12-28 16:08:52')],
      true
    );
    sandbox.RV_RAW = [mk('kkvtest', '2026-12-28 15:42:26')];
    sandbox.RV_RAW[0].plan = 'change'; // 使用者剛做的、跟新資料無關的編輯
    sandbox._rvSaveRaw();
    await new Promise(r => setTimeout(r, 10)); // 等非同步的合併流程跑完

    const savedRaw = JSON.parse(store['crm_rv_raw_27S1']);
    assert(names(savedRaw) === 'kkvtest,葉瑄昀,許樂宣', 'Case5: 存檔後 localStorage 應該含有雲端新增的資料');
    assert(names(sandbox.RV_RAW) === 'kkvtest,葉瑄昀,許樂宣', 'Case5: 記憶體裡的 RV_RAW 也要補上，不然畫面看不到');
    assert(sandbox.RV_RAW.find(e => e.name === 'kkvtest').plan === 'change', 'Case5: 使用者剛做的編輯要保留');
    assert(renderCalls.stu === 1 && renderCalls.trial === 1, 'Case5: 合併到新資料時要刷新畫面');
  }

  // Case 6：雲端讀取失敗（離線/尚未登入），應該退回原本行為：只存這個分頁自己的資料，不要卡住
  {
    sandbox._rvSetBaseline('27S1', []);
    const renderCalls = setupSaveRawTest(null, false);
    sandbox.RV_RAW = [mk('只有本機這筆', '2026-12-28 10:00:00')];
    sandbox._rvSaveRaw();
    await new Promise(r => setTimeout(r, 10));
    const savedRaw = JSON.parse(store['crm_rv_raw_27S1']);
    assert(names(savedRaw) === '只有本機這筆', 'Case6: 讀不到雲端時應該照常存本機這份，不要卡住');
    assert(renderCalls.stu === 0, 'Case6: 沒有合併到新資料時不需要額外刷新畫面');
  }

  // Case 7：雲端沒有新資料（本機就是最新的），存檔後不應該觸發不必要的重新渲染
  {
    sandbox._rvSetBaseline('27S1', [mk('A', '2026-12-01 00:00:00')]);
    const renderCalls = setupSaveRawTest([mk('A', '2026-12-01 00:00:00')], true);
    sandbox.RV_RAW = [mk('A', '2026-12-01 00:00:00')];
    sandbox.RV_RAW[0].fallback = '回到原時段';
    sandbox._rvSaveRaw();
    await new Promise(r => setTimeout(r, 10));
    const savedRaw = JSON.parse(store['crm_rv_raw_27S1']);
    assert(savedRaw[0].fallback === '回到原時段', 'Case7: 正常情況下存檔內容應該正確');
    assert(renderCalls.stu === 0, 'Case7: 雲端沒有新資料時不應該觸發多餘的重新渲染');
  }

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
