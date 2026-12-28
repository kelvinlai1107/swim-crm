// Round AE：
// 1) 「套用所有選擇」「全部恢復預設」原本只在狀態文字後面默默加字，容易被忽
//    略（看起來像沒反應），改成明顯閃現提示後再恢復（_rvDupsFlashMsg）
// 2) 重複填單新增「刪除開始前的重複回覆」批次刪除功能（RVdupsDeleteBeforeStart）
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
function mk(name, submit, hall, plan) { return { name: name, hall: hall || '北屯', plan: plan || 'same', submit: submit, fallback: '', cur_cls: '', wls: [] }; }

function buildSandbox() {
  const sandbox = {};
  sandbox.window = sandbox;
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox._curSeason = '27S1';
  sandbox._msalEmail = 'kelvin1107@lalasobaby.com';
  sandbox.confirmQueue = [];
  sandbox.confirm = (msg) => { sandbox.confirmQueue.push(msg); return sandbox._confirmAnswer !== false; };
  sandbox.alertLog = [];
  sandbox.alert = (msg) => { sandbox.alertLog.push(msg); };

  const elements = {
    'rv-dups-status': { textContent: '共 0 人需確認（換班相關）・0 人僅原班重複（已自動保留最新）・0 人已排除', style: {}, attrs: {},
      getAttribute(n){ return this.attrs[n]==null?null:this.attrs[n]; },
      setAttribute(n,v){ this.attrs[n]=v; },
      removeAttribute(n){ delete this.attrs[n]; }
    }
  };
  sandbox.document = { getElementById: (id) => elements[id] || null };
  sandbox._els = elements;

  let timers = [];
  sandbox.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  sandbox._fireTimers = () => { const t = timers; timers = []; t.forEach(x => x.fn()); };

  sandbox.RVbuildWL = () => {};
  sandbox.RVrender = () => {};
  sandbox.RVstuRender = () => {};
  sandbox.RVrenderDups = () => {
    var s = elements['rv-dups-status'];
    var allDups = sandbox.RV_DUPS;
    var dups = allDups.filter(d => d.entries.some(e => e.plan === 'change'));
    var sameOnlyCount = allDups.length - dups.length;
    var excluded = dups.filter(d => sandbox.RV_CHOICES[d.name] === -1).length;
    s.textContent = '共 '+dups.length+' 人需確認（換班相關）・'+sameOnlyCount+' 人僅原班重複（已自動保留最新）・'+excluded+' 人已排除';
  };
  sandbox.RVattachDupTooltips = () => {};
  sandbox.RV_CHOICES = {};
  sandbox.RV_DUPS = [];
  sandbox._rvMarkDeleted = () => {}; // 批次刪除測試裡不需要驗證刪除紀錄本身（已有專門測試），這裡只驗證刪除流程
  sandbox._rvSaveRaw = () => {};

  const code =
    extractFn('_rvEntryKey') + '\n' +
    extractFn('_rvNormDt') + '\n' +
    extractFn('_rvIsBeforeStart') + '\n' +
    extractFn('_rvStartDtKey') + '\n' +
    extractFn('RVstuGetStartDt') + '\n' +
    extractFn('RVstuSetStartDt') + '\n' +
    extractFn('RVrebuildDups') + '\n' +
    extractFn('RVdupsDeleteEntry') + '\n' +
    extractFn('_rvSaveChoices') + '\n' +
    extractFn('_rvDupsFlashMsg') + '\n' +
    extractFn('RVdupsApplyAll') + '\n' +
    extractFn('RVdupsResetAll') + '\n' +
    extractFn('RVdupsDeleteBeforeStart') + '\n';
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

// ---- 1) _rvDupsFlashMsg：閃現提示後應該恢復原本文字 ----
{
  const sandbox = buildSandbox();
  const s = sandbox._els['rv-dups-status'];
  const original = s.textContent;
  sandbox._rvDupsFlashMsg('✓ 測試訊息', 100);
  assert(s.textContent === '✓ 測試訊息', 'Flash: 應該立刻顯示提示訊息');
  assert(s.style.color === 'var(--tl)' && s.style.fontWeight === '600', 'Flash: 應該明顯標色加粗');
  sandbox._fireTimers();
  assert(s.textContent === original, 'Flash: 時間到後應該恢復成原本的統計文字');
  assert(s.style.color === '' && s.style.fontWeight === '', 'Flash: 時間到後應該恢復成原本樣式');
}

// ---- 2) RVdupsApplyAll / RVdupsResetAll 都應該觸發明顯提示 ----
{
  const sandbox = buildSandbox();
  sandbox.RVdupsApplyAll();
  assert(sandbox._els['rv-dups-status'].textContent.indexOf('✓') >= 0, 'RVdupsApplyAll: 應該顯示明顯的套用成功提示');

  const sandbox2 = buildSandbox();
  sandbox2.RVdupsResetAll();
  assert(sandbox2._els['rv-dups-status'].textContent.indexOf('✓') >= 0, 'RVdupsResetAll: 應該顯示明顯的恢復預設提示');
}

// ---- 3) RVdupsDeleteBeforeStart：尚未設定開始時間時應該提醒，不執行刪除 ----
{
  const sandbox = buildSandbox();
  sandbox.RV_RAW = [mk('小明', '2026-12-20 10:00:00'), mk('小明', '2026-12-27 09:00:00')];
  sandbox.RVrebuildDups();
  sandbox.RVdupsDeleteBeforeStart();
  assert(sandbox.alertLog.length === 1 && sandbox.alertLog[0].indexOf('設定本季問卷開始填寫時間') >= 0, '未設定開始時間時應該提醒先去設定，而不是直接報錯或刪除');
  assert(sandbox.RV_RAW.length === 2, '未設定開始時間時不應該刪除任何資料');
}

// ---- 4) 設定好開始時間後，重複填單裡早於開始時間的那幾筆應該被批次刪除，
//        開始時間後的那筆要保留 ----
{
  const sandbox = buildSandbox();
  sandbox.RVstuSetStartDt('2026-12-26T13:00');
  sandbox.RV_RAW = [
    mk('小明', '2026-12-20 10:00:00', '北屯', 'same'),   // 開始前的測試填答，應刪除
    mk('小明', '2026-12-27 09:00:00', '北屯', 'change'), // 開始後的正式填答，保留
    mk('小華', '2026-12-21 08:00:00', '西屯', 'same'),   // 開始前，應刪除
    mk('小華', '2026-12-28 08:00:00', '西屯', 'change'), // 開始後，保留
    mk('阿強', '2026-12-28 09:00:00', '西屯', 'change')  // 不是重複填單，不受影響
  ];
  sandbox.RVrebuildDups();
  sandbox.RVdupsDeleteBeforeStart();

  const names = sandbox.RV_RAW.map(e => e.name + '@' + e.submit).sort();
  assert(names.length === 3, '應該只刪除開始前的兩筆重複填單，其餘三筆都保留');
  assert(names.indexOf('小明@2026-12-20 10:00:00') < 0, '小明開始前的那筆應該被刪除');
  assert(names.indexOf('小明@2026-12-27 09:00:00') >= 0, '小明開始後的那筆應該保留');
  assert(names.indexOf('小華@2026-12-21 08:00:00') < 0, '小華開始前的那筆應該被刪除');
  assert(names.indexOf('小華@2026-12-28 08:00:00') >= 0, '小華開始後的那筆應該保留');
  assert(names.indexOf('阿強@2026-12-28 09:00:00') >= 0, '非重複填單的資料不應該受影響');
}

// ---- 5) 某人「全部」填表記錄都在開始時間前——不列入批次刪除，另外提醒 ----
{
  const sandbox = buildSandbox();
  sandbox.RVstuSetStartDt('2026-12-26T13:00');
  sandbox.RV_RAW = [
    mk('小明', '2026-12-20 10:00:00', '北屯', 'same'),  // 應刪除（還有其他開始後的填答）
    mk('小明', '2026-12-27 09:00:00', '北屯', 'change'),
    mk('小芳', '2026-12-18 09:00:00', '西屯', 'same'),  // 全部都在開始前，不應被批次刪除
    mk('小芳', '2026-12-19 09:00:00', '西屯', 'change')
  ];
  sandbox.RVrebuildDups();
  sandbox.RVdupsDeleteBeforeStart();

  const names = sandbox.RV_RAW.map(e => e.name).sort();
  assert(names.filter(n => n === '小芳').length === 2, '小芳全部填表記錄都在開始時間前，兩筆都不應該被批次刪除');
  assert(names.filter(n => n === '小明').length === 1, '小明開始前的那筆仍應正常被刪除');
  assert(sandbox.confirmQueue[0].indexOf('小芳') >= 0, '確認視窗裡應該提醒小芳需要自行確認');
}

// ---- 6) 沒有任何早於開始時間的重複填單時，應提醒「沒有可刪除」而不是靜默什麼都不做 ----
{
  const sandbox = buildSandbox();
  sandbox.RVstuSetStartDt('2026-12-01T00:00');
  sandbox.RV_RAW = [
    mk('小明', '2026-12-20 10:00:00', '北屯', 'same'),
    mk('小明', '2026-12-27 09:00:00', '北屯', 'change')
  ];
  sandbox.RVrebuildDups();
  sandbox.RVdupsDeleteBeforeStart();
  assert(sandbox.alertLog.length === 1 && sandbox.alertLog[0].indexOf('目前沒有早於開始填寫時間的重複回覆') >= 0, '沒有可刪除的資料時應該明確告知，而不是沒反應');
  assert(sandbox.RV_RAW.length === 2, '沒有可刪除時資料不應該變動');
}

// ---- 7) 使用者在確認視窗按取消，不應該刪除任何資料 ----
{
  const sandbox = buildSandbox();
  sandbox._confirmAnswer = false;
  sandbox.RVstuSetStartDt('2026-12-26T13:00');
  sandbox.RV_RAW = [
    mk('小明', '2026-12-20 10:00:00', '北屯', 'same'),
    mk('小明', '2026-12-27 09:00:00', '北屯', 'change')
  ];
  sandbox.RVrebuildDups();
  sandbox.RVdupsDeleteBeforeStart();
  assert(sandbox.RV_RAW.length === 2, '取消確認後不應該刪除任何資料');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
