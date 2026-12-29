// Round BM：「重複填單」改成「手動篩選」（底下含「重複填單」／「提早填單」
// 兩個子分頁）
// 1) 重複填單裡還沒選定保留哪一筆（換班相關）的學員，續報表單填寫先當作未填
// 2) 新增「待與家長確認」狀態，一樣視同未填；可篩選館別／狀態
// 3) 提早填單（單一一筆、早於問卷開始填寫時間）審核通過前也視同未填；
//    審核拒絕（刪除）後續報表單填寫顯示「提早填」標籤，追蹤紀錄可查閱原始內容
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

function fakeEl(extra) {
  return Object.assign({
    textContent: '', value: '', style: {}, attrs: {}, classList: {
      _set: {},
      add: function (c) { this._set[c] = true; },
      remove: function (c) { delete this._set[c]; },
      contains: function (c) { return !!this._set[c]; }
    },
    getAttribute(n) { return this.attrs[n] == null ? null : this.attrs[n]; },
    setAttribute(n, v) { this.attrs[n] = v; },
    removeAttribute(n) { delete this.attrs[n]; }
  }, extra || {});
}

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
  sandbox._confirmAnswer = true;
  sandbox.confirm = (msg) => { sandbox.confirmQueue.push(msg); return sandbox._confirmAnswer !== false; };
  sandbox.alertLog = [];
  sandbox.alert = (msg) => { sandbox.alertLog.push(msg); };

  sandbox.HCL = { '西屯': 't-bl', '北屯': 't-pu' };
  sandbox.CLS_TC = { '親子A': 't-tl', '親子B': 't-tl', '幼兒C': 't-bl', '幼兒D': 't-bl', '兒童E': 't-am', '兒童F': 't-am' };

  const elements = {
    'rv-dups-status': fakeEl({ textContent: '' }),
    'rv-dups-badge': fakeEl({ textContent: '' }),
    'rv-dups-body': fakeEl({ innerHTML: '' }),
    'rv-dups-hall': fakeEl({ value: '' }),
    'rv-dups-status-filter': fakeEl({ value: '' }),
    'rv-dups-main': fakeEl({ style: {} }),
    'rv-early-main': fakeEl({ style: {} }),
    'rv-early-body': fakeEl({ innerHTML: '' }),
    'rv-early-status': fakeEl({ textContent: '' }),
    'rv-dups-subtab-dups': fakeEl({}),
    'rv-dups-subtab-early': fakeEl({})
  };
  sandbox.document = {
    getElementById: (id) => elements[id] || null,
    querySelectorAll: (sel) => {
      if (sel === '#rv-dups-subtabs .ptab') return [elements['rv-dups-subtab-dups'], elements['rv-dups-subtab-early']];
      return [];
    },
    createElement: () => ({ style: {}, className: '', innerHTML: '', appendChild: function () {}, classList: { add: function () {}, remove: function () {} } }),
    body: { appendChild: (el) => { elements['rv-followup-modal'] = el; } }
  };
  sandbox._els = elements;

  sandbox.RVbuildWL = () => { sandbox._wlBuilt = (sandbox._wlBuilt || 0) + 1; };
  sandbox.RVrender = () => {};
  sandbox.RVstuRender = () => {};
  sandbox.RVattachDupTooltips = () => {};
  sandbox.RVformFillRender = () => { sandbox._formFillRendered = (sandbox._formFillRendered || 0) + 1; };
  sandbox.RV_CHOICES = {};
  sandbox.RV_DUPS = [];
  sandbox._rvMarkDeleted = () => {};
  sandbox._rvSaveRaw = () => {};
  // 追蹤紀錄共用key要靠_rvBuildFormalRoster比對姓名，這裡直接給假名單，
  // 不用牽到完整的_rvPrevSeasonSlots那一串相依
  sandbox._rvBuildFormalRoster = () => sandbox._fakeRoster || [];

  const code =
    extractFn('_rvEntryKey') + '\n' +
    extractFn('_rvStartDtKey') + '\n' +
    extractFn('RVstuGetStartDt') + '\n' +
    extractFn('RVstuSetStartDt') + '\n' +
    extractFn('_rvNormDt') + '\n' +
    extractFn('_rvIsBeforeStart') + '\n' +
    extractFn('RVrebuildDups') + '\n' +
    extractFn('RVdupsDeleteEntry') + '\n' +
    extractFn('RVdupsConfirmDelete') + '\n' +
    extractFn('_rvSaveChoices') + '\n' +
    extractFn('RVdupsSelect') + '\n' +
    extractFn('RVdupsExclude') + '\n' +
    extractFn('RVdupsReset') + '\n' +
    extractFn('RVdupsPendingParent') + '\n' +
    extractFn('_rvResolveRosterKeyByName') + '\n' +
    extractFn('RVdupsFollowupOpen') + '\n' +
    extractFn('_rvDupsFlashMsg') + '\n' +
    extractFn('RVdupsApplyAll') + '\n' +
    extractFn('RVdupsResetAll') + '\n' +
    extractFn('RVdupsDeleteBeforeStart') + '\n' +
    extractFn('RVdupsSubTab') + '\n' +
    extractFn('RVrenderDups') + '\n' +
    extractFn('_rvEarlyApprovedKey') + '\n' +
    extractFn('_rvGetEarlyApproved') + '\n' +
    extractFn('_rvSetEarlyApproved') + '\n' +
    extractFn('_rvEarlyRejectedKey') + '\n' +
    extractFn('_rvGetEarlyRejectedAll') + '\n' +
    extractFn('_rvSetEarlyRejectedAll') + '\n' +
    extractFn('_rvGetEarlyRejected') + '\n' +
    extractFn('_rvAddEarlyRejected') + '\n' +
    extractFn('RVearlyApprove') + '\n' +
    extractFn('RVearlyReject') + '\n' +
    extractFn('RVearlyRender') + '\n' +
    extractFn('_rvPlanTag') + '\n' +
    extractFn('_trialDedupedByName') + '\n' +
    extractFn('_rvFollowupKey') + '\n' +
    extractFn('_rvGetFollowups') + '\n' +
    extractFn('_rvSetFollowups') + '\n' +
    extractFn('_rvGetFollowupList') + '\n' +
    extractFn('_rvLatestFollowup') + '\n' +
    extractFn('_rvAddFollowup') + '\n' +
    extractFn('_rvFmtDeletedAt') + '\n' +
    extractFn('RVfollowupOpen') + '\n' +
    extractFn('RVfollowupRender') + '\n';
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

// ============================================================================
// 1) _trialDedupedByName：換班相關的重複填單，還沒選定保留哪一筆之前視同未填
// ============================================================================
{
  const sandbox = buildSandbox();
  sandbox.RV_RAW = [
    mk('小明', '2026-08-30 10:00:00', '北屯', 'change'),
    mk('小明', '2026-08-25 10:00:00', '北屯', 'change')
  ];
  let dedup = sandbox._trialDedupedByName();
  assert(!dedup['小明'], '換班重複、尚未選定時，_trialDedupedByName不應該包含這個人（視同未填）');

  sandbox.RV_CHOICES['小明'] = 0;
  dedup = sandbox._trialDedupedByName();
  assert(dedup['小明'] && dedup['小明'].submit === '2026-08-30 10:00:00', '選定第0筆之後，應該回傳那一筆');
}

// ---- 1b) 僅原班重複（沒有plan=change）維持原本行為：預設最新一筆 ----
{
  const sandbox = buildSandbox();
  sandbox.RV_RAW = [
    mk('小華', '2026-08-30 10:00:00', '北屯', 'same'),
    mk('小華', '2026-08-25 10:00:00', '北屯', 'same')
  ];
  const dedup = sandbox._trialDedupedByName();
  assert(dedup['小華'] && dedup['小華'].submit === '2026-08-30 10:00:00', '僅原班重複、未手動選擇時，應該維持預設保留最新一筆');
}

// ---- 1c) 排除全部 / 待與家長確認 都應該視同未填 ----
{
  const sandbox = buildSandbox();
  sandbox.RV_RAW = [
    mk('小芳', '2026-08-30 10:00:00', '北屯', 'change'),
    mk('小芳', '2026-08-25 10:00:00', '北屯', 'change')
  ];
  sandbox.RV_CHOICES['小芳'] = -1;
  let dedup = sandbox._trialDedupedByName();
  assert(!dedup['小芳'], '已排除全部時應該視同未填');

  sandbox.RV_CHOICES['小芳'] = 'pending_parent';
  dedup = sandbox._trialDedupedByName();
  assert(!dedup['小芳'], '待與家長確認時應該視同未填');
}

// ---- 1d) 提早填單（單一一筆、早於開始時間）審核通過前視同未填 ----
{
  const sandbox = buildSandbox();
  sandbox.RVstuSetStartDt('2026-12-26T13:00');
  sandbox.RV_RAW = [mk('阿強', '2026-12-20 09:00:00', '西屯', 'change')];
  let dedup = sandbox._trialDedupedByName();
  assert(!dedup['阿強'], '提早填單尚未審核時應該視同未填');

  sandbox.RVearlyApprove('阿強', '2026-12-20 09:00:00');
  dedup = sandbox._trialDedupedByName();
  assert(dedup['阿強'] && dedup['阿強'].submit === '2026-12-20 09:00:00', '審核通過（納入已填）後應該算已填');
}

// ---- 1e) 開始時間之後的單筆填答不受影響，正常算已填 ----
{
  const sandbox = buildSandbox();
  sandbox.RVstuSetStartDt('2026-12-26T13:00');
  sandbox.RV_RAW = [mk('小美', '2026-12-28 09:00:00', '西屯', 'same')];
  const dedup = sandbox._trialDedupedByName();
  assert(dedup['小美'], '開始時間後的正常填答應該直接算已填');
}

// ============================================================================
// 2) RVrenderDups：館別／狀態篩選、待與家長確認按鈕、標籤文字
// ============================================================================
{
  const sandbox = buildSandbox();
  sandbox.RV_RAW = [
    mk('小明', '2026-08-30 10:00:00', '北屯', 'change'),
    mk('小明', '2026-08-25 10:00:00', '北屯', 'change'),
    mk('小華', '2026-08-30 10:00:00', '西屯', 'change'),
    mk('小華', '2026-08-25 10:00:00', '西屯', 'change')
  ];
  sandbox.RVrebuildDups();
  sandbox.RVrenderDups();
  let body = sandbox._els['rv-dups-body'].innerHTML;
  assert(body.indexOf('小明') >= 0 && body.indexOf('小華') >= 0, '預設（不篩選）應該同時顯示兩館的重複填單');
  assert(body.indexOf('待選擇確認') >= 0, '尚未選定時應該顯示「待選擇確認」標籤（取代舊的「預設最新」）');
  assert(body.indexOf('待與家長確認') >= 0, '應該有「待與家長確認」按鈕');

  sandbox._els['rv-dups-hall'].value = '西屯';
  sandbox.RVrenderDups();
  body = sandbox._els['rv-dups-body'].innerHTML;
  assert(body.indexOf('小華') >= 0 && body.indexOf('小明') < 0, '篩選西屯館時應該只顯示西屯的重複填單');

  sandbox._els['rv-dups-hall'].value = '';
  sandbox.RVdupsPendingParent('小明');
  sandbox.RVrenderDups();
  body = sandbox._els['rv-dups-body'].innerHTML;
  assert(sandbox.RV_CHOICES['小明'] === 'pending_parent', 'RVdupsPendingParent應該把choice設成pending_parent');

  sandbox._els['rv-dups-status-filter'].value = 'pending_parent';
  sandbox.RVrenderDups();
  body = sandbox._els['rv-dups-body'].innerHTML;
  assert(body.indexOf('小明') >= 0 && body.indexOf('小華') < 0, '篩選「待與家長確認」時應該只顯示小明');

  sandbox._els['rv-dups-status-filter'].value = '';
  sandbox.RVrenderDups();
  body = sandbox._els['rv-dups-body'].innerHTML;
  assert(body.indexOf('恢復') >= 0, '待與家長確認狀態的卡片應該有「恢復」按鈕而不是「排除全部」');

  sandbox.RVdupsReset('小明');
  sandbox.RVrenderDups();
  assert(sandbox.RV_CHOICES['小明'] === undefined, 'RVdupsReset應該把待與家長確認恢復成未決定');
}

// ---- 2b) 名字可以點進去開追蹤紀錄（跟續報表單填寫共用同一份追蹤歷程） ----
{
  const sandbox = buildSandbox();
  sandbox._fakeRoster = [
    { key: '一|09:00|A|JA|小明', name: '小明', hallZh: '北屯', letter: 'A', day: '一', time: '09:00', teacher: 'JA' }
  ];
  sandbox.RV_RAW = [
    mk('小明', '2026-08-30 10:00:00', '北屯', 'change'),
    mk('小明', '2026-08-25 10:00:00', '北屯', 'change')
  ];
  sandbox.RVrebuildDups();
  sandbox.RVdupsFollowupOpen('小明');
  assert(sandbox._rvFollowupCur || sandbox.window._rvFollowupCur, 'RVdupsFollowupOpen應該找到對應的正式生名單位子並開啟追蹤視窗');
  assert(sandbox.window._rvFollowupCur.key === '一|09:00|A|JA|小明', '應該用姓名比對到正式生名單的同一把key');

  sandbox._rvAddFollowup('27S1', '一|09:00|A|JA|小明', '已電話聯繫，等待回覆');
  const list = sandbox._rvGetFollowupList('27S1', '一|09:00|A|JA|小明');
  assert(list.length === 1 && list[0].note === '已電話聯繫，等待回覆', '從重複填單加的追蹤紀錄應該存到同一把key底下');
}

// ---- 2c) 名單裡完全找不到對應的人，應該提醒而不是整個報錯 ----
{
  const sandbox = buildSandbox();
  sandbox._fakeRoster = [];
  sandbox.RV_RAW = [mk('查無此人', '2026-08-30 10:00:00', '北屯', 'change'), mk('查無此人', '2026-08-25 10:00:00', '北屯', 'change')];
  sandbox.RVrebuildDups();
  sandbox.RVdupsFollowupOpen('查無此人');
  assert(sandbox.alertLog.length === 1 && sandbox.alertLog[0].indexOf('找不到') >= 0, '名單裡找不到對應的人時應該alert提醒，而不是整個報錯');
}

// ============================================================================
// 3) RVdupsSubTab：子分頁切換
// ============================================================================
{
  const sandbox = buildSandbox();
  sandbox.RVstuSetStartDt('2026-12-26T13:00');
  sandbox.RV_RAW = [mk('小強', '2026-12-20 09:00:00', '西屯', 'same')];

  sandbox.RVdupsSubTab('early');
  assert(sandbox._els['rv-early-main'].style.display === '', '切到提早填單時，提早填單區塊應該顯示');
  assert(sandbox._els['rv-dups-main'].style.display === 'none', '切到提早填單時，重複填單區塊應該隱藏');
  assert(sandbox._els['rv-dups-subtab-early'].classList.contains('active'), '提早填單分頁按鈕應該標成active');
  assert(!sandbox._els['rv-dups-subtab-dups'].classList.contains('active'), '重複填單分頁按鈕不應該是active');
  assert(sandbox._els['rv-early-body'].innerHTML.indexOf('小強') >= 0, '切到提早填單應該立刻重畫出目前待審核的人');

  sandbox.RVdupsSubTab('dups');
  assert(sandbox._els['rv-dups-main'].style.display === '', '切回重複填單時，重複填單區塊應該顯示');
  assert(sandbox._els['rv-early-main'].style.display === 'none', '切回重複填單時，提早填單區塊應該隱藏');
}

// ============================================================================
// 4) RVearlyRender / RVearlyApprove / RVearlyReject
// ============================================================================
{
  const sandbox = buildSandbox();
  sandbox.RVearlyRender();
  assert(sandbox._els['rv-early-body'].innerHTML.indexOf('設定本季問卷開始填寫時間') >= 0, '尚未設定開始時間時，應該提醒先去設定');
}

{
  const sandbox = buildSandbox();
  sandbox.RVstuSetStartDt('2026-12-26T13:00');
  sandbox.RV_RAW = [
    mk('小強', '2026-12-20 09:00:00', '西屯', 'same'),
    mk('小玉', '2026-12-21 09:00:00', '西屯', 'change'),
    mk('小芮', '2026-12-28 09:00:00', '西屯', 'same'), // 開始時間後，不應該出現
    mk('重複仔', '2026-12-20 08:00:00', '北屯', 'change'),
    mk('重複仔', '2026-12-25 08:00:00', '北屯', 'change') // 有兩筆，屬於重複填單範疇，不該出現在提早填單
  ];
  sandbox.RVearlyRender();
  let body = sandbox._els['rv-early-body'].innerHTML;
  assert(body.indexOf('小強') >= 0 && body.indexOf('小玉') >= 0, '早於開始時間的單筆填答應該出現在提早填單列表');
  assert(body.indexOf('小芮') < 0, '開始時間之後的填答不應該出現在提早填單列表');
  assert(body.indexOf('重複仔') < 0, '有多筆（重複填單）的人不應該出現在提早填單列表，交給重複填單處理');
  assert(sandbox._els['rv-early-status'].textContent.indexOf('2') >= 0, '狀態文字應該顯示尚待審核的筆數');

  // 納入已填
  sandbox.RVearlyApprove('小強', '2026-12-20 09:00:00');
  sandbox.RVearlyRender();
  body = sandbox._els['rv-early-body'].innerHTML;
  assert(body.indexOf('小強') < 0, '納入已填後，應該從待審核列表消失');
  assert(sandbox._wlBuilt >= 1, 'RVearlyApprove應該觸發候補名單等重新計算');
  assert(sandbox._formFillRendered >= 1, 'RVearlyApprove應該觸發續報表單填寫重新整理');

  // 直接刪除
  sandbox._confirmAnswer = true;
  sandbox.RVearlyReject('小玉', '2026-12-21 09:00:00');
  assert(sandbox.confirmQueue.length === 1, '刪除提早填單前應該先confirm');
  sandbox.RVearlyRender();
  body = sandbox._els['rv-early-body'].innerHTML;
  assert(body.indexOf('小玉') < 0, '刪除後應該從待審核列表消失');
  assert(!sandbox.RV_RAW.some(function (e) { return e.name === '小玉'; }), '刪除後RV_RAW裡不應該再有這筆資料');

  const archived = sandbox._rvGetEarlyRejected('27S1', '小玉');
  assert(archived.length === 1 && archived[0].content.submit === '2026-12-21 09:00:00', '刪除前應該把完整填寫內容備份起來，供之後查閱');
}

// ---- 4b) 取消確認時不應該真的刪除 ----
{
  const sandbox = buildSandbox();
  sandbox.RVstuSetStartDt('2026-12-26T13:00');
  sandbox.RV_RAW = [mk('小安', '2026-12-20 09:00:00', '西屯', 'same')];
  sandbox._confirmAnswer = false;
  sandbox.RVearlyReject('小安', '2026-12-20 09:00:00');
  assert(sandbox.RV_RAW.length === 1, '取消確認時不應該刪除資料');
  assert(sandbox._rvGetEarlyRejected('27S1', '小安').length === 0, '取消確認時不應該留下備份紀錄');
}

// ============================================================================
// 5) 續報表單填寫未填列：提早填被刪除後顯示「提早填」標籤；追蹤紀錄視窗
//    可以查閱被刪除的提早填寫內容
// ============================================================================
{
  const sandbox = buildSandbox();
  sandbox._fakeRoster = [
    { key: '一|09:00|A|JA|小玉', name: '小玉', hallZh: '西屯', letter: 'A', day: '一', time: '09:00', teacher: 'JA' }
  ];
  sandbox._rvAddEarlyRejected('27S1', '小玉', { name: '小玉', submit: '2026-12-21 09:00:00', hall: '西屯', plan: 'change', cur_cls: '幼兒C', wls: [{ hall: '西屯', class: '幼兒D', slots: [{ rank: 1, slot: '週一09:00' }] }] });

  sandbox.RVfollowupOpen('一|09:00|A|JA|小玉');
  const html2 = sandbox._els['rv-followup-modal'].innerHTML;
  assert(html2.indexOf('提早填寫內容（已刪除，僅供查閱）') >= 0, '追蹤紀錄視窗應該顯示被刪除的提早填寫內容區塊');
  assert(html2.indexOf('幼兒C') >= 0, '應該顯示原本填寫的目前班別');
}

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
