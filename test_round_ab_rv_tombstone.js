// Round AB：修正「已刪除的資料，過一陣子又自己跑回來」的問題——另一個分頁/裝置
// 記憶體裡還留著刪除之前的舊名單，之後做任何存檔動作就會把舊名單存回去，復活
// 已刪除的紀錄。解法：加上「刪除紀錄」(tombstone)，不管本機記憶體是不是過時，
// 存檔/匯入前都要先排除掉刪除紀錄裡的資料。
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
function mk(name, submit) { return { name: name, hall: '北屯', plan: 'same', submit: submit, fallback: '', cur_cls: '', wls: [] }; }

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

// ---- _rvMergeRaw：加上 tombstones 參數的純函式測試 ----

// Case 1：本機記憶體還留著一筆已經刪除的資料（過時的分頁），雲端也還留著舊版本
// （還沒同步到這次刪除）；合併後兩邊都不應該讓這筆資料存活
{
  const tombstones = {};
  tombstones[sandbox._rvEntryKey({ name: '王小明', submit: '2026-12-20 10:00:00' })] = Date.now();
  const baseline = [mk('王小明', '2026-12-20 10:00:00'), mk('陳小華', '2026-12-21 10:00:00')];
  const localCur = [mk('王小明', '2026-12-20 10:00:00'), mk('陳小華', '2026-12-21 10:00:00')]; // 過時分頁，記憶體裡還有王小明
  const remoteCur = [mk('王小明', '2026-12-20 10:00:00'), mk('陳小華', '2026-12-21 10:00:00')]; // 雲端也還沒同步到這次刪除
  const r = sandbox._rvMergeRaw(baseline, localCur, remoteCur, tombstones);
  assert(names(r.merged) === '陳小華', 'Case1: 已刪除的資料不應該因為本機或雲端還留著舊版本就復活');
}

// Case 2：雲端有新資料，同時本機也還留著別的已刪除資料——兩件事互不影響
{
  const tombstones = {};
  tombstones[sandbox._rvEntryKey({ name: '舊測試資料', submit: '2026-12-01 00:00:00' })] = Date.now();
  const baseline = [mk('舊測試資料', '2026-12-01 00:00:00')];
  const localCur = [mk('舊測試資料', '2026-12-01 00:00:00')]; // 過時分頁
  const remoteCur = [mk('舊測試資料', '2026-12-01 00:00:00'), mk('新同學', '2026-12-28 17:00:00')];
  const r = sandbox._rvMergeRaw(baseline, localCur, remoteCur, tombstones);
  assert(names(r.merged) === '新同學', 'Case2: 已刪除的不該復活、雲端新增的要補進來，兩者互不干擾');
  assert(names(r.addedFromRemote) === '新同學', 'Case2: addedFromRemote 應該正確回報新增的那筆');
}

// Case 3：沒有任何刪除紀錄時，行為應該跟舊版一致（向後相容）
{
  const baseline = [mk('A', '2026-12-01 00:00:00')];
  const localCur = [mk('A', '2026-12-01 00:00:00')];
  const remoteCur = [mk('A', '2026-12-01 00:00:00'), mk('B', '2026-12-02 00:00:00')];
  const r = sandbox._rvMergeRaw(baseline, localCur, remoteCur); // 不傳 tombstones
  assert(names(r.merged) === 'A,B', 'Case3: 沒有刪除紀錄時應維持原本行為');
}

// ---- _rvMergeTombstones：合併兩份刪除紀錄 ----
{
  const a = { k1: 100, k2: 200 };
  const b = { k2: 150, k3: 300 };
  const merged = sandbox._rvMergeTombstones(a, b);
  assert(Object.keys(merged).sort().join(',') === 'k1,k2,k3', 'Tombstone合併: 應該包含兩邊所有的 key');
  assert(merged.k2 === 200, 'Tombstone合併: 同一個 key 要保留時間比較新的那個');
}

// ---- _rvMarkDeleted：標記刪除紀錄 ----
{
  store['crm_rv_deleted_27S1'] = undefined;
  Object.keys(store).forEach(k => { if (k === 'crm_rv_deleted_27S1') delete store[k]; });
  sandbox._rvMarkDeleted('27S1', '測試學員', '2026-12-28 10:00:00');
  const t = sandbox._rvGetTombstones('27S1');
  const key = sandbox._rvEntryKey({ name: '測試學員', submit: '2026-12-28 10:00:00' });
  assert(typeof t[key] === 'object' && typeof t[key].at === 'number', '_rvMarkDeleted: 應該把這筆資料的 key 記錄到刪除紀錄裡（含刪除時間）');
}

// ---- _rvSaveRaw 串接測試：刪除紀錄要能擋住「舊分頁存檔把已刪除資料存回去」----

function resetStore() { Object.keys(store).forEach(k => delete store[k]); }

function setupSaveRawTest(remoteData, remoteTombstones, accountLoggedIn) {
  resetStore();
  sandbox.RV_RAW = [];
  const renderCalls = { stu: 0, trial: 0 };
  sandbox.RVrebuildDups = () => {};
  sandbox.RVbuildWL = () => {};
  sandbox.RVstuRender = () => { renderCalls.stu++; };
  sandbox.RVrender = () => { renderCalls.trial++; };
  sandbox.RVrenderDups = () => {};
  sandbox.RVstuMatchRender = () => {};
  sandbox.window._spFetchRemoteKey = function (key) {
    if (!accountLoggedIn) return Promise.resolve(null);
    if (key === 'crm_rv_raw_27S1') return Promise.resolve(JSON.stringify(remoteData));
    if (key === 'crm_rv_deleted_27S1') return Promise.resolve(JSON.stringify(remoteTombstones || {}));
    return Promise.resolve(null);
  };
  return renderCalls;
}

return (async () => {
  // Case 4：這個分頁記憶體裡還留著「王小明」（刪除前就載入的舊名單），但王小明
  // 已經在另一個分頁被刪除、也已經寫入刪除紀錄了。這個分頁做一次無關的存檔，
  // 王小明不應該因此復活。
  {
    sandbox._rvSetBaseline('27S1', [mk('王小明', '2026-12-20 10:00:00'), mk('陳小華', '2026-12-21 10:00:00')]);
    const remoteTombstones = {};
    remoteTombstones[sandbox._rvEntryKey({ name: '王小明', submit: '2026-12-20 10:00:00' })] = Date.now();
    const renderCalls = setupSaveRawTest(
      [mk('陳小華', '2026-12-21 10:00:00')], // 雲端已經沒有王小明了
      remoteTombstones,
      true
    );
    sandbox.RV_RAW = [mk('王小明', '2026-12-20 10:00:00'), mk('陳小華', '2026-12-21 10:00:00')]; // 這個分頁記憶體還是舊的
    sandbox.RV_RAW[1].plan = 'change'; // 剛做的、跟王小明無關的編輯
    sandbox._rvSaveRaw();
    await new Promise(r => setTimeout(r, 10));

    const savedRaw = JSON.parse(store['crm_rv_raw_27S1']);
    assert(names(savedRaw) === '陳小華', 'Case4: 已經被刪除並記錄的王小明，不應該因為這個分頁記憶體還是舊的就被存回去復活');
    assert(savedRaw[0].plan === 'change', 'Case4: 這個分頁剛做的編輯仍然要保留');
  }

  // Case 5：本機這個分頁才剛做了刪除（還沒同步出去），雲端的刪除紀錄還沒看到；
  // 存檔後，本機的刪除紀錄要能正確寫出去，供其他分頁之後讀取
  {
    sandbox._rvSetBaseline('27S1', [mk('測試甲', '2026-12-28 09:00:00')]);
    setupSaveRawTest([mk('測試甲', '2026-12-28 09:00:00')], {}, true);
    sandbox.RV_RAW = [mk('測試甲', '2026-12-28 09:00:00')];
    // 模擬使用者按下刪除
    const idx = sandbox.RV_RAW.findIndex(e => e.name === '測試甲');
    sandbox.RV_RAW.splice(idx, 1);
    sandbox._rvMarkDeleted('27S1', '測試甲', '2026-12-28 09:00:00');
    sandbox._rvSaveRaw();
    await new Promise(r => setTimeout(r, 10));

    const savedRaw = JSON.parse(store['crm_rv_raw_27S1']);
    const savedTomb = JSON.parse(store['crm_rv_deleted_27S1']);
    assert(savedRaw.length === 0, 'Case5: 存檔後這筆被刪除的資料不應該出現在存檔內容裡');
    assert(typeof savedTomb[sandbox._rvEntryKey({ name: '測試甲', submit: '2026-12-28 09:00:00' })] === 'object', 'Case5: 刪除紀錄應該被正確存出去');
  }

  // Case 6：離線/尚未登入時，本機自己的刪除紀錄仍然要套用，不能因為讀不到雲端
  // 就讓已刪除的資料意外留下來
  {
    sandbox._rvSetBaseline('27S1', []);
    setupSaveRawTest(null, null, false);
    const tomb = {};
    tomb[sandbox._rvEntryKey({ name: '離線測試', submit: '2026-12-28 08:00:00' })] = Date.now();
    sandbox._rvSetTombstones('27S1', tomb);
    sandbox.RV_RAW = [mk('離線測試', '2026-12-28 08:00:00'), mk('正常學員', '2026-12-28 08:30:00')];
    sandbox._rvSaveRaw();
    await new Promise(r => setTimeout(r, 10));
    const savedRaw = JSON.parse(store['crm_rv_raw_27S1']);
    assert(names(savedRaw) === '正常學員', 'Case6: 離線時也要套用本機既有的刪除紀錄，排除已刪除的資料');
  }

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
