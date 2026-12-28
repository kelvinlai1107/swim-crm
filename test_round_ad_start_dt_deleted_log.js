// Round AD：
// 1) 學員志願總覽新增「問卷開始填寫」設定與篩選（_rvIsBeforeStart / _rvNormDt）
// 2) 刪除紀錄加上操作帳號（_rvMarkDeleted 存 {at,by}），並能還原成可查核清單
//    （_rvDeletedRows），相容舊版本純數字時間戳的刪除紀錄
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

// ---- 1) _rvNormDt / _rvIsBeforeStart ----
{
  const sandbox = {};
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(extractFn('_rvNormDt') + '\n' + extractFn('_rvIsBeforeStart'), sandbox);

  assert(sandbox._rvNormDt('2026-12-28 14:54:55') === '2026-12-28T14:54:55', '_rvNormDt: 填單時間格式(空格+秒)要轉成標準格式');
  assert(sandbox._rvNormDt('2026-12-26T13:00') === '2026-12-26T13:00:00', '_rvNormDt: datetime-local 輸入(無秒數)要補上秒數');
  assert(sandbox._rvNormDt('') === '', '_rvNormDt: 空字串要回傳空字串');

  assert(sandbox._rvIsBeforeStart('2026-12-26 10:00:00', '2026-12-26T13:00') === true, '開始填寫前: 10:00 早於 13:00 開放時間，應為 true');
  assert(sandbox._rvIsBeforeStart('2026-12-26 14:00:00', '2026-12-26T13:00') === false, '開始填寫前: 14:00 晚於 13:00 開放時間，應為 false');
  assert(sandbox._rvIsBeforeStart('2026-12-26 13:00:00', '2026-12-26T13:00') === false, '開始填寫前: 剛好等於開放時間不算「早於」');
  assert(sandbox._rvIsBeforeStart('2026-12-26 10:00:00', '') === false, '開始填寫前: 沒有設定開始時間時，不應該篩掉任何資料');
  assert(sandbox._rvIsBeforeStart('', '2026-12-26T13:00') === false, '開始填寫前: 沒有填單時間的資料不應該被當成「早於」');
}

// ---- 2) RVstuGetStartDt / RVstuSetStartDt（per-season 儲存）----
{
  const sandbox = {};
  sandbox.window = sandbox;
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox._curSeason = '27S1';
  let renderCount = 0;
  sandbox.RVstuRender = () => { renderCount++; };
  vm.createContext(sandbox);
  vm.runInContext(extractFn('_rvStartDtKey') + '\n' + extractFn('RVstuGetStartDt') + '\n' + extractFn('RVstuSetStartDt'), sandbox);

  assert(sandbox.RVstuGetStartDt() === '', '尚未設定時應該回傳空字串');
  sandbox.RVstuSetStartDt('2026-12-26T13:00');
  assert(store['crm_rv_start_27S1'] === '2026-12-26T13:00', '設定後應存到 per-season 的 key');
  assert(sandbox.RVstuGetStartDt() === '2026-12-26T13:00', '存好後應該讀得回來');
  assert(renderCount === 1, '設定後應該觸發重新渲染');

  sandbox._curSeason = '26S3';
  assert(sandbox.RVstuGetStartDt() === '', '不同季別應該各自獨立，不互相影響');

  sandbox._curSeason = '27S1';
  sandbox.RVstuSetStartDt('');
  assert(store['crm_rv_start_27S1'] === undefined, '清空設定時應該把 key 移除');
}

// ---- 3) _rvMarkDeleted 存 {at, by}，_rvMergeTombstones 相容新舊格式並正確挑最新 ----
{
  const sandbox = {};
  sandbox.window = sandbox;
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox._msalEmail = 'kelvin1107@lalasobaby.com';
  const code =
    extractFn('_rvEntryKey') + '\n' +
    extractFn('_rvTombstoneKey') + '\n' +
    extractFn('_rvGetTombstones') + '\n' +
    extractFn('_rvSetTombstones') + '\n' +
    extractFn('_rvMergeTombstones') + '\n' +
    extractFn('_rvMarkDeleted') + '\n' +
    extractFn('_rvTombstoneAt') + '\n' +
    extractFn('_rvTombstoneBy') + '\n' +
    extractFn('_rvDeletedRows') + '\n' +
    extractFn('_rvFmtDeletedAt') + '\n';
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  sandbox._rvMarkDeleted('27S1', '測試甲', '2026-12-26 10:00:00');
  const t = sandbox._rvGetTombstones('27S1');
  const key = sandbox._rvEntryKey({ name: '測試甲', submit: '2026-12-26 10:00:00' });
  assert(typeof t[key] === 'object', '_rvMarkDeleted: 應該存成物件格式，不是純數字');
  assert(t[key].by === 'kelvin1107@lalasobaby.com', '_rvMarkDeleted: 應該記錄目前登入的帳號');
  assert(typeof t[key].at === 'number', '_rvMarkDeleted: 應該記錄刪除時間');

  // 相容舊版本：舊的 tombstone 可能只是純數字時間戳，合併/讀取都不能壞掉
  assert(sandbox._rvTombstoneAt(12345) === 12345, '_rvTombstoneAt: 舊版純數字格式要能正確取出時間');
  assert(sandbox._rvTombstoneBy(12345) === '', '_rvTombstoneBy: 舊版純數字格式沒有帳號資訊，應回傳空字串');
  assert(sandbox._rvTombstoneAt({ at: 999, by: 'x' }) === 999, '_rvTombstoneAt: 新版物件格式要能正確取出時間');
  assert(sandbox._rvTombstoneBy({ at: 999, by: 'x' }) === 'x', '_rvTombstoneBy: 新版物件格式要能正確取出帳號');

  const merged = sandbox._rvMergeTombstones(
    { k1: { at: 100, by: 'a@x.com' }, k2: 500 },         // 舊版純數字 k2
    { k1: 50, k2: { at: 600, by: 'b@x.com' } }             // k1 是舊版，但比較舊；k2 是新版，比較新
  );
  assert(merged.k1.at === 100 && merged.k1.by === 'a@x.com', '合併: 新舊混合時，較新的那筆(k1=100>50)要保留，且是物件格式');
  assert(sandbox._rvTombstoneAt(merged.k2) === 600, '合併: k2 應該保留較新的那筆(600>500)');

  // _rvDeletedRows：還原成查核用的列表，含姓名/填單時間/帳號/刪除時間，並按刪除時間新到舊排序
  sandbox._rvSetTombstones('27S2', {});
  sandbox._rvMarkDeleted('27S2', '甲生', '2026-12-01 09:00:00');
  const t2 = sandbox._rvGetTombstones('27S2');
  const k2key = sandbox._rvEntryKey({ name: '甲生', submit: '2026-12-01 09:00:00' });
  t2[k2key].at = Date.now() - 10000; // 比下面這筆更早刪除
  sandbox._rvSetTombstones('27S2', t2);
  sandbox._rvMarkDeleted('27S2', '乙生', '2026-12-02 09:00:00');

  const rows = sandbox._rvDeletedRows('27S2');
  assert(rows.length === 2, '_rvDeletedRows: 應該列出這一季全部的刪除紀錄');
  assert(rows[0].name === '乙生', '_rvDeletedRows: 應該依刪除時間新到舊排序（最近刪除的在最上面）');
  assert(rows[0].submit === '2026-12-02 09:00:00', '_rvDeletedRows: 應該正確拆出原本的填單時間');
  assert(rows[0].by === 'kelvin1107@lalasobaby.com', '_rvDeletedRows: 應該正確拆出操作帳號');
  assert(rows[1].name === '甲生', '_rvDeletedRows: 第二新的紀錄順序要正確');

  assert(sandbox._rvFmtDeletedAt(0) === '--', '_rvFmtDeletedAt: 沒有時間戳時應該顯示 --');
  assert(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(sandbox._rvFmtDeletedAt(Date.now())), '_rvFmtDeletedAt: 應該輸出可讀的日期時間格式');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
