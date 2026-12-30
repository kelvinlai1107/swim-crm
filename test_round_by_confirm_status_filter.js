// Round BY：Kelvin反映已填表的人現在也能留追蹤紀錄了，篩選狀態切到「已填」
// 時，右邊那個「追蹤狀態」篩選器應該要能用來篩「已確認/未確認」（有沒有
// 留過追蹤紀錄），而且文字要換成已填情境看得懂的說法，不要再沿用「未填」
// 才有意義的「已追蹤/尚未追蹤」字樣。
//
// 2026-12-30重大修正：原本判斷「已確認」用的是時間戳記比較（追蹤紀錄的
// 時間是不是在填單時間之後），但Kelvin指出這樣仍然會誤判——submit是學員
// 在問卷上填寫的原始時間，門市老師卻是依照Kelvin手動「更新問卷資料」匯
// 入後、系統畫面當下顯示的已填/未填去追蹤，兩者時間基準不同，可能有幾
// 小時到一天的落差。改成直接在新增追蹤紀錄的當下，記錄「這一刻系統畫面
// 顯示這個人是已填還是未填」(filled旗標)，判斷「已確認」只看這個旗標，
// 不再事後用時間回推。這個測試驗證：
// 1) 篩選狀態是「已填」時，#rv-followup-status的選項文字要換成「確認狀態
//    不拘/未確認/已確認」；是「未填」或「全部」時維持原本「追蹤狀態不拘/
//    尚未追蹤/已追蹤」
// 2) 選「已確認」只會留下有filled:true追蹤紀錄的已填表列；選「未確認」
//    只會留下沒有filled:true追蹤紀錄的已填表列；對不到正式生名單座位
//    (key是null)的列視為未確認
// 3) 以前只要選了追蹤狀態篩選，已填表列會整排消失——這個行為要修掉
// 4) 只有filled:false(填表前追蹤)的紀錄，不應該被算成「已確認」，即使它
//    的時間戳記晚於submit也一樣（不再是用時間判斷）
// 5) _rvRosterKeyIsFilled(key)要能正確反查這個roster位子現在是不是已經
//    對應到一筆填表資料；RVfollowupSubmit()要在送出追蹤時呼叫這個函式、
//    把結果傳給_rvAddFollowup記下來
// 6) 篩選狀態是「全部」時，追蹤狀態篩選器要整個隱藏並重置選擇
// 7) 「未填」的篩選不應該有「方案」篩選（未填還不知道對方會選什麼方案），
//    切到「未填」狀態時要整個隱藏並重置選擇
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
  sandbox.confirm = () => true;
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  const els = {};
  els['rv-form-status'] = { value: formStatusValue || '' };
  els['rv-plan'] = { value: '', style: {} };
  els['rv-followup-status'] = {
    value: followupStatusValue || '',
    style: {},
    options: [{ textContent: '追蹤狀態不拘' }, { textContent: '尚未追蹤' }, { textContent: '已追蹤' }]
  };
  sandbox.document = {
    getElementById: (id) => {
      if (!els[id]) els[id] = { value: '', style: {}, textContent: '', innerHTML: '', classList: { add(){}, remove(){} }, focus(){} };
      return els[id];
    },
    createElement: () => ({ classList: { add(){}, remove(){} }, style: {} }),
    body: { appendChild: () => {} },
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
  sandbox._rvGetFollowupTemplates = function () { return []; };
  sandbox._rvSetFollowupTemplates = function () {};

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
    extractFn('_rvRosterKeyIsFilled') + '\n' +
    extractFn('_rvFollowupHasPostFill') + '\n' +
    extractFn('_rvNormDt') + '\n' +
    extractFn('RVformFillRender') + '\n' +
    extractFn('RVfollowupOpen') + '\n' +
    extractFn('RVfollowupRender') + '\n' +
    extractFn('RVfollowupSubmit') + '\n';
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

// ---- Part 2：已填表列依「已確認/未確認」篩選（用filled旗標，不是時間戳記）----
(function () {
  const sandbox = makeSandbox('filled', '');
  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;

  // 陳小美、王小明都已填表；只有陳小美留過一筆filled:true的追蹤紀錄
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });
  sandbox.RV_RAW.push({ name: '王小明', hall: '西屯', plan: 'same', cur_cls: '親子A', submit: '2026-12-01 11:00', wls: [] });
  sandbox._rvAddFollowup('27S1', chenKey, '已電話確認續報方案', true);

  // 篩選「已確認」：只剩陳小美
  sandbox._els['rv-followup-status'].value = 'tracked';
  sandbox.RVformFillRender();
  let bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('陳小美') >= 0, '篩選「已確認」時，有filled:true追蹤紀錄的陳小美應該要出現');
  assert(bodyHtml.indexOf('王小明') < 0, '篩選「已確認」時，沒有追蹤紀錄的王小明不應該出現');

  // 篩選「未確認」：只剩王小明
  sandbox._els['rv-followup-status'].value = 'untracked';
  sandbox.RVformFillRender();
  bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('王小明') >= 0, '篩選「未確認」時，沒有追蹤紀錄的王小明應該要出現');
  assert(bodyHtml.indexOf('陳小美') < 0, '篩選「未確認」時，有filled:true追蹤紀錄的陳小美不應該出現');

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

// ---- Part 4：filled:false(填表前追蹤)的紀錄不算「已確認」，就算它的時間
// 戳記(at)晚於submit也一樣——這就是Kelvin實際回報的bug：門市老師在系統
// 還顯示「未填」的當下送出追蹤(filled:false)，可能因為Kelvin稍晚才匯入
// 問卷資料，讓這筆追蹤紀錄的「送出時間」在時鐘上反而晚於學員問卷上填寫
// 的submit時間——改成看filled旗標後，這種情況不會再被誤判 ----
(function () {
  const sandbox = makeSandbox('filled', 'tracked');
  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;

  // 陳小美問卷上填寫的時間是12/29 15:16，但追蹤紀錄是12/29 20:17（時間
  // 上比submit晚），可是這筆追蹤是門市老師在系統還顯示「未填」時送出的
  // (filled:false)——Kelvin的匯入比較晚，系統那時候還沒反映她已經填了
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-29 15:16', wls: [] });
  const preFillAt = new Date('2026-12-29T20:17:00').getTime();
  sandbox._rvSetFollowups('27S1', { [chenKey]: [{ at: preFillAt, by: 'yuna0219@lalasobaby.com', note: '12/29訊息通知', filled: false }] });

  sandbox.RVformFillRender();
  let bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('陳小美') < 0,
    '篩選「已確認」時，只有filled:false(填表前追蹤)紀錄的陳小美不應該算已確認、不應該出現，即使追蹤時間晚於submit也一樣');

  sandbox._els['rv-followup-status'].value = 'untracked';
  sandbox.RVformFillRender();
  bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('陳小美') >= 0,
    '篩選「未確認」時，只有filled:false紀錄的陳小美應該算未確認、正常出現');

  // 現在補一筆filled:true的追蹤紀錄，這時候才真的算「已確認」
  sandbox._rvAddFollowup('27S1', chenKey, '已電話確認續報方案（填表後）', true);
  sandbox._els['rv-followup-status'].value = 'tracked';
  sandbox.RVformFillRender();
  bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;
  assert(bodyHtml.indexOf('陳小美') >= 0,
    '補上filled:true的追蹤紀錄之後，篩選「已確認」應該要能看到陳小美了');
})();

// ---- Part 5：_rvRosterKeyIsFilled要能正確反查；RVfollowupSubmit()送出
// 追蹤紀錄時要自動呼叫它、把結果傳給_rvAddFollowup記下來（不用使用者/
// 呼叫端自己傳wasFilled，這是bug真正發生的地方——如果這裡沒接起來，
// 不管底層filled旗標邏輯多正確，實際送出的每一筆都會被記成filled:false）----
(function () {
  const sandbox = makeSandbox('filled', '');
  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;
  const wangKey = roster.find(r => r.name === '王小明').key;

  // 陳小美已填表，王小明還沒填
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });

  assert(sandbox._rvRosterKeyIsFilled(chenKey) === true, '_rvRosterKeyIsFilled對已經對應到填表資料的座位應該回傳true');
  assert(sandbox._rvRosterKeyIsFilled(wangKey) === false, '_rvRosterKeyIsFilled對還沒對應到填表資料的座位應該回傳false');
  assert(sandbox._rvRosterKeyIsFilled(null) === false, '_rvRosterKeyIsFilled對null應該回傳false，不應該報錯');

  // 透過真正的UI流程送出追蹤紀錄：開啟已填的陳小美 -> 填寫內容 -> 送出
  sandbox.RVfollowupOpen(chenKey);
  sandbox._els['rv-followup-note'] = { value: '已電話確認續報方案' };
  sandbox.RVfollowupSubmit();
  let list = sandbox._rvGetFollowupList('27S1', chenKey);
  assert(list.length === 1, '送出追蹤紀錄後應該查得到1筆');
  assert(list[0].filled === true, 'RVfollowupSubmit對已填表的陳小美送出追蹤，應該自動記錄filled:true，實際：' + JSON.stringify(list[0]));

  // 開啟未填的王小明 -> 填寫內容 -> 送出
  sandbox.RVfollowupOpen(wangKey);
  sandbox._els['rv-followup-note'] = { value: '已傳Line訊息提醒，等待回覆' };
  sandbox.RVfollowupSubmit();
  let listWang = sandbox._rvGetFollowupList('27S1', wangKey);
  assert(listWang.length === 1, '送出追蹤紀錄後應該查得到1筆');
  assert(listWang[0].filled === false, 'RVfollowupSubmit對還沒填表的王小明送出追蹤，應該自動記錄filled:false，實際：' + JSON.stringify(listWang[0]));
})();

// ---- Part 6：篩選狀態是「全部」時，追蹤狀態篩選器要整個隱藏、並清空殘留
// 的選擇，不能讓已經選好的「已確認/未確認」在篩選器消失之後還偷偷生效 ----
(function () {
  const sandbox = makeSandbox('filled', 'tracked');
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });
  sandbox.RV_RAW.push({ name: '王小明', hall: '西屯', plan: 'same', cur_cls: '親子A', submit: '2026-12-01 11:00', wls: [] });
  sandbox.RVformFillRender();
  assert(sandbox._els['rv-followup-status'].style.display === '',
    '篩選狀態是「已填」時，追蹤狀態篩選器應該要顯示');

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

// ---- Part 7：Kelvin反映「未填」的篩選不應該有「方案」篩選，因為未填還
// 不知道對方會選什麼方案。切到「未填」狀態時，「方案」篩選器要整個隱藏、
// 並重置殘留的選擇，避免殘留的方案篩選還偷偷把整排未填的人篩光 ----
(function () {
  const sandbox = makeSandbox('unfilled', '');
  sandbox._els['rv-plan'] = { value: 'change', style: {} };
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

  sandbox._els['rv-form-status'].value = 'filled';
  sandbox.RVformFillRender();
  assert(sandbox._els['rv-plan'].style.display === '',
    '篩選狀態切回「已填」時，方案篩選器應該要重新顯示');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
