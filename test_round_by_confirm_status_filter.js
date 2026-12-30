// Round BY：Kelvin反映已填表的人現在也能留追蹤紀錄了，篩選狀態切到「已填」
// 時，右邊那個「追蹤狀態」篩選器應該要能用來篩「已確認/未確認」（有沒有
// 留過追蹤紀錄），而且文字要換成已填情境看得懂的說法，不要再沿用「未填」
// 才有意義的「已追蹤/尚未追蹤」字樣。這個測試驗證：
// 1) 篩選狀態是「已填」時，#rv-followup-status的選項文字要換成「確認狀態
//    不拘/未確認/已確認」；是「未填」或「全部」時維持原本「追蹤狀態不拘/
//    尚未追蹤/已追蹤」
// 2) 選「已確認」只會留下有追蹤紀錄的已填表列；選「未確認」只會留下沒有
//    追蹤紀錄的已填表列；對不到正式生名單座位(key是null)的列視為未確認
// 3) 以前只要選了追蹤狀態篩選，已填表列會整排消失——這個行為要修掉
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

function makeSandbox(formStatusValue, followupStatusValue) {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.alert = (m) => { sandbox._lastAlert = m; };
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  const els = {};
  els['rv-form-status'] = { value: formStatusValue || '' };
  els['rv-followup-status'] = {
    value: followupStatusValue || '',
    style: {},
    options: [{ textContent: '追蹤狀態不拘' }, { textContent: '尚未追蹤' }, { textContent: '已追蹤' }]
  };
  sandbox.document = {
    getElementById: (id) => {
      if (!els[id]) els[id] = { value: '', style: {}, textContent: '', innerHTML: '' };
      return els[id];
    },
    activeElement: null,
    querySelectorAll: () => []
  };
  sandbox._els = els;
  sandbox._curSeason = '27S1';
  sandbox.CLS_TC = {};
  sandbox.HCL = { '西屯': 't-bl', '北屯': 't-pu' };
  sandbox.RV_MATCH_NONE_LABEL = '（查無此人）';
  sandbox.RV_CHOICES = {};
  sandbox.RV_RAW = [];
  sandbox.RVstuGetStartDt = function () { return ''; };
  sandbox.RVstuMatchRender = undefined;
  sandbox._rvShortReason = function (t) { return t || ''; };
  sandbox._rvGetEarlyRejected = function () { return []; };
  sandbox._rvGetFollowupList_real_called = [];

  // 正式生名單兩個座位：西屯 親子B 週三15:00 小美老師 -> 陳小美；
  //                     西屯 親子A 週二09:30 CP -> 王小明
  sandbox._rvPrevSeasonSlots = function (h) {
    if (h === 'X') {
      return [
        { day: '三', time: '15:00', cls: 'B', teacher: '小美老師', students: [{ name: '陳小美' }] },
        { day: '二', time: '09:30', cls: 'A', teacher: 'CP', students: [{ name: '王小明' }] }
      ];
    }
    return [];
  };
  sandbox._rvPrevSeasonSeat = function () { return []; };

  vm.createContext(sandbox);
  const code =
    extractFn('_rvClassLetters') + '\n' +
    extractFn('_rvBuildFormalRoster') + '\n' +
    extractFn('_rvHistTagsHtml') + '\n' +
    extractFn('_trialDedupedByName') + '\n' +
    extractFn('_rvStuMatchKey') + '\n' +
    extractFn('_rvGetStuMatch') + '\n' +
    extractFn('_rvSetStuMatch') + '\n' +
    extractFn('_rvMatchRoster') + '\n' +
    extractFn('_rvStuStats') + '\n' +
    extractFn('_rvFmtDeletedAt') + '\n' +
    extractFn('_rvFollowupKey') + '\n' +
    extractFn('_rvGetFollowups') + '\n' +
    extractFn('_rvSetFollowups') + '\n' +
    extractFn('_rvGetFollowupList') + '\n' +
    extractFn('_rvLatestFollowup') + '\n' +
    extractFn('_rvAddFollowup') + '\n' +
    extractFn('_rvFollowupIsPostFill') + '\n' +
    extractFn('_rvFollowupHasPostFill') + '\n' +
    extractFn('_rvNormDt') + '\n' +
    extractFn('RVformFillRender') + '\n';
  vm.runInContext(code, sandbox);
  return sandbox;
}

// ---- Part 1：選項文字會隨篩選狀態切換 ----
(function () {
  let sandbox = makeSandbox('filled', '');
  sandbox.RVformFillRender();
  let opts = sandbox._els['rv-followup-status'].options;
  assert(opts[0].textContent === '確認狀態不拘', '「已填」狀態下，第一個選項應該改成「確認狀態不拘」，實際是：' + opts[0].textContent);
  assert(opts[1].textContent === '未確認', '「已填」狀態下，第二個選項應該改成「未確認」');
  assert(opts[2].textContent === '已確認', '「已填」狀態下，第三個選項應該改成「已確認」');

  sandbox = makeSandbox('unfilled', '');
  sandbox.RVformFillRender();
  opts = sandbox._els['rv-followup-status'].options;
  assert(opts[0].textContent === '追蹤狀態不拘', '「未填」狀態下，應該維持原本「追蹤狀態不拘」');
  assert(opts[1].textContent === '尚未追蹤', '「未填」狀態下，應該維持原本「尚未追蹤」');
  assert(opts[2].textContent === '已追蹤', '「未填」狀態下，應該維持原本「已追蹤」');

  sandbox = makeSandbox('', '');
  sandbox.RVformFillRender();
  opts = sandbox._els['rv-followup-status'].options;
  assert(opts[0].textContent === '追蹤狀態不拘', '「全部」狀態下，應該維持原本「追蹤狀態不拘」');
})();

// ---- Part 2：已填表列依「已確認/未確認」篩選 ----
(function () {
  const sandbox = makeSandbox('filled', '');
  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;

  // 陳小美、王小明都已填表；只有陳小美留過追蹤紀錄
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });
  sandbox.RV_RAW.push({ name: '王小明', hall: '西屯', plan: 'same', cur_cls: '親子A', submit: '2026-12-01 11:00', wls: [] });
  sandbox._rvAddFollowup('27S1', chenKey, '已電話確認續報方案');

  // 篩選「已確認」：只剩陳小美
  sandbox._els['rv-followup-status'].value = 'tracked';
  sandbox.RVformFillRender();
  let bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('陳小美') >= 0, '篩選「已確認」時，有追蹤紀錄的陳小美應該要出現');
  assert(bodyHtml.indexOf('王小明') < 0, '篩選「已確認」時，沒有追蹤紀錄的王小明不應該出現');

  // 篩選「未確認」：只剩王小明
  sandbox._els['rv-followup-status'].value = 'untracked';
  sandbox.RVformFillRender();
  bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('王小明') >= 0, '篩選「未確認」時，沒有追蹤紀錄的王小明應該要出現');
  assert(bodyHtml.indexOf('陳小美') < 0, '篩選「未確認」時，有追蹤紀錄的陳小美不應該出現');

  // 不篩選：兩個都要出現（確認以前「只要選了追蹤篩選、已填表列整排消失」
  // 的舊行為已經修掉——這裡用空字串模擬「沒選」，兩人應該都在）
  sandbox._els['rv-followup-status'].value = '';
  sandbox.RVformFillRender();
  bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('陳小美') >= 0 && bodyHtml.indexOf('王小明') >= 0,
    '沒有選追蹤狀態篩選時，已填表的兩個人都應該正常顯示（不應該因為篩選器存在就整排消失）');
})();

// ---- Part 3：對不到正式生名單座位（key是null）的列，篩選時視為「未確認」----
(function () {
  const sandbox = makeSandbox('filled', 'tracked');
  // 查無人：填了表，但姓名對不到任何正式生名單座位，key會是null
  sandbox.RV_RAW.push({ name: '查無人', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 11:00', wls: [] });
  sandbox.RVformFillRender();
  let bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('查無人') < 0, '篩選「已確認」時，對不到座位(key為null)的列沒辦法查追蹤紀錄，應該視為未確認、不應該出現');

  sandbox._els['rv-followup-status'].value = 'untracked';
  sandbox.RVformFillRender();
  bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('查無人') >= 0, '篩選「未確認」時，對不到座位(key為null)的列應該被當作未確認、正常出現');
})();

// ---- Part 4：填表前留下的追蹤紀錄不算「已確認」，只有填表後新增的追蹤
// 紀錄才算（Kelvin反映：已確認單純是看填表後有沒有實際做過追蹤這個動作）
(function () {
  const sandbox = makeSandbox('filled', 'tracked');
  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;

  // 陳小美12/15填表，但追蹤紀錄是12/1留的（填表前門市老師催填的紀錄），
  // 這種不算「已確認」
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-15 10:00', wls: [] });
  const preFillAt = new Date('2026-12-01T09:00:00').getTime();
  sandbox._rvSetFollowups('27S1', { [chenKey]: [{ at: preFillAt, by: 'a@b.com', note: '催填提醒' }] });

  sandbox.RVformFillRender();
  let bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('陳小美') < 0,
    '篩選「已確認」時，只有填表前追蹤紀錄(沒有填表後的追蹤)的陳小美不應該算已確認、不應該出現');

  sandbox._els['rv-followup-status'].value = 'untracked';
  sandbox.RVformFillRender();
  bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('陳小美') >= 0,
    '篩選「未確認」時，只有填表前追蹤紀錄的陳小美應該算未確認、正常出現');

  // 現在補一筆填表後(12/20)的追蹤紀錄，這時候才真的算「已確認」
  sandbox._rvAddFollowup('27S1', chenKey, '已電話確認續報方案（填表後）');
  // 手動把剛新增那筆的at改成填表後的時間點，避免測試跑太久之後失真
  const all = sandbox._rvGetFollowups('27S1');
  all[chenKey][all[chenKey].length - 1].at = new Date('2026-12-20T09:00:00').getTime();
  sandbox._rvSetFollowups('27S1', all);

  sandbox._els['rv-followup-status'].value = 'tracked';
  sandbox.RVformFillRender();
  bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('陳小美') >= 0,
    '補上填表後的追蹤紀錄之後，篩選「已確認」應該要能看到陳小美了');
})();

// ---- Part 5：篩選狀態是「全部」時，追蹤狀態篩選器要整個隱藏、並清空殘留
// 的選擇，不能讓已經選好的「已確認/未確認」在篩選器消失之後還偷偷生效 ----
(function () {
  const sandbox = makeSandbox('filled', 'tracked');
  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });
  sandbox.RV_RAW.push({ name: '王小明', hall: '西屯', plan: 'same', cur_cls: '親子A', submit: '2026-12-01 11:00', wls: [] });
  // 先在「已填」狀態選「已確認」，確認篩選器有正常顯示
  sandbox.RVformFillRender();
  assert(sandbox._els['rv-followup-status'].style.display === '',
    '篩選狀態是「已填」時，追蹤狀態篩選器應該要顯示');

  // 切到「全部」：篩選器應該整個隱藏，而且選擇要被重置成空字串
  sandbox._els['rv-form-status'].value = '';
  sandbox.RVformFillRender();
  assert(sandbox._els['rv-followup-status'].style.display === 'none',
    '篩選狀態切到「全部」時，追蹤狀態篩選器應該要隱藏');
  assert(sandbox._els['rv-followup-status'].value === '',
    '篩選狀態切到「全部」時，追蹤狀態篩選器殘留的選擇應該要被重置清空');
  let bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('陳小美') >= 0 && bodyHtml.indexOf('王小明') >= 0,
    '篩選狀態是「全部」時，不應該因為篩選器裡殘留的「已確認」選擇而把人篩掉，兩個人都應該正常顯示');
})();

// ---- Part 6：2026-12-30修正——Kelvin反映「已確認」還是把填表前的追蹤算
// 進去，根本原因是submit欄位是Excel/SurveyCake匯入的原始字串，不保證是
// new Date()能正確解析的格式，直接拿去new Date()解析可能失準（例如解析
// 成遠早於實際時間的日期，導致所有追蹤紀錄都被誤判成「填表後」）。修正
// 後應該跟全站其他比較填單時間字串的地方(_rvIsBeforeStart)一樣，只用
// _rvNormDt正規化成同樣格式後直接比字串，不透過new Date()解析時間戳記 ----
(function () {
  const fnSrc = extractFn('_rvFollowupIsPostFill');
  assert(fnSrc.indexOf('.getTime()') < 0,
    '_rvFollowupIsPostFill不應該再把submit字串丟進new Date()解析成時間戳記比較（submit格式不保證new Date()解析得正確），實際原始碼：' + fnSrc);
  assert(fnSrc.indexOf('_rvNormDt(submit)') >= 0, '_rvFollowupIsPostFill應該用_rvNormDt正規化submit字串，跟全站其他地方一致');
  assert(fnSrc.indexOf('_rvFmtDeletedAt(followupAt)') >= 0, '_rvFollowupIsPostFill應該把追蹤紀錄的at(時間戳記)格式化成跟submit同樣形狀的字串再比較');
})();

// ---- Part 7：Kelvin反映「未填」的篩選不應該有「方案」篩選，因為未填還
// 不知道對方會選什麼方案。切到「未填」狀態時，「方案」篩選器要整個隱藏、
// 並重置殘留的選擇，避免殘留的方案篩選還偷偷把整排未填的人篩光 ----
(function () {
  const sandbox = makeSandbox('unfilled', '');
  sandbox._els['rv-plan'] = { value: 'change', style: {} };
  const roster = sandbox._rvBuildFormalRoster();
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });
  // 王小明還沒填表

  sandbox.RVformFillRender();
  assert(sandbox._els['rv-plan'].style.display === 'none',
    '篩選狀態是「未填」時，方案篩選器應該要隱藏');
  assert(sandbox._els['rv-plan'].value === '',
    '篩選狀態切到「未填」時，方案篩選器殘留的選擇應該要被重置清空');
  let bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('王小明') >= 0,
    '篩選狀態是「未填」時，不應該因為方案篩選器裡殘留的選擇而把未填的王小明篩掉');

  // 切回「已填」，方案篩選器應該要重新顯示
  sandbox._els['rv-form-status'].value = 'filled';
  sandbox.RVformFillRender();
  assert(sandbox._els['rv-plan'].style.display === '',
    '篩選狀態切回「已填」時，方案篩選器應該要重新顯示');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
