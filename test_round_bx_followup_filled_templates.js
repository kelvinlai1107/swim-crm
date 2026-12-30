// Round BX：Kelvin提出兩個追蹤紀錄相關的需求：
// 1) 原本「追蹤紀錄」只有「未填」那幾列才能填寫/編輯，已填表的人應該要
//    一樣能用（追蹤紀錄資料本來就是用roster key存，跟這個人有沒有填表
//    無關，只是缺一個UI入口），而且打開之後要能繼續看到填表前累積的
//    追蹤歷程。
// 2) 追蹤紀錄視窗下面要能自己編輯維護一組「常用文字」（例如「已訊息
//    通知」「已訊息確認」），點一下就能直接帶入文字框，不用重打。
//
// 這個測試檔驗證：已填表列的「學員」欄位對應到正式生名單座位時，操作欄
// 會出現「追蹤紀錄」按鈕（帶正確的roster key）；對不到座位的「對應待確
// 認」列則不會有這顆按鈕；透過這顆按鈕打開的視窗能看到填表前留下的追蹤
// 歷程、也能送出新的一筆；以及常用文字的新增/刪除/點選帶入/草稿保留。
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

function makeSandbox() {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.alert = (m) => { sandbox._lastAlert = m; };
  sandbox.confirm = (m) => { sandbox._lastConfirm = m; return sandbox._confirmReturn !== false; };
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox.document = {
    getElementById: (id) => {
      if (!sandbox._els) sandbox._els = {};
      if (!sandbox._els[id]) sandbox._els[id] = { value: '', style: {}, textContent: '', innerHTML: '', classList: { add() {}, remove() {} }, focus() {} };
      return sandbox._els[id];
    },
    createElement: () => ({ style: {}, className: '', appendChild() {}, classList: { add() {}, remove() {} } }),
    body: { appendChild: (el) => { sandbox._els['rv-followup-modal'] = el; } },
    activeElement: null,
    querySelectorAll: () => []
  };
  sandbox._curSeason = '27S1';
  sandbox._msalEmail = 'kelvin1107@lalasobaby.com';
  sandbox.CLS_TC = {};
  sandbox.HCL = { '西屯': 't-bl', '北屯': 't-pu' };
  sandbox.RV_MATCH_NONE_LABEL = '（查無此人）';
  sandbox.RV_CHOICES = {};
  sandbox.RV_RAW = [];
  sandbox.RVstuGetStartDt = function () { return ''; };
  sandbox.RVstuMatchRender = undefined;
  sandbox._rvShortReason = function (t) { return t || ''; };
  sandbox._rvGetEarlyRejected = function () { return []; };

  // 正式生名單只有一個座位：西屯 親子B 週三15:00 小美老師 -> 陳小美
  sandbox._rvPrevSeasonSlots = function (h) {
    if (h === 'X') {
      return [{ day: '三', time: '15:00', cls: 'B', teacher: '小美老師', students: [{ name: '陳小美' }] }];
    }
    return [];
  };
  sandbox._rvPrevSeasonSeat = function () { return []; }; // 這個測試不驗證歷史標籤，回傳空陣列即可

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
    extractFn('_rvFollowupTemplateKey') + '\n' +
    extractFn('_rvGetFollowupTemplates') + '\n' +
    extractFn('_rvSetFollowupTemplates') + '\n' +
    extractFn('RVformFillRender') + '\n' +
    extractFn('RVfollowupOpen') + '\n' +
    extractFn('RVfollowupRender') + '\n' +
    extractFn('RVfollowupSubmit') + '\n' +
    extractFn('_rvFollowupKeepDraftThenRerender') + '\n' +
    extractFn('RVfollowupUseTemplate') + '\n' +
    extractFn('RVfollowupAddTemplate') + '\n' +
    extractFn('RVfollowupRemoveTemplate') + '\n';
  vm.runInContext(code, sandbox);
  return sandbox;
}

// ---- Part 1：已填表列要出現「追蹤紀錄」按鈕（對應到座位的才有） ----
(function () {
  const sandbox = makeSandbox();
  // 陳小美：對應到正式生名單座位，已填原班續報
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });
  // 查無人：填了表，但姓名完全對不到正式生名單裡任何一個座位（待確認列）
  sandbox.RV_RAW.push({ name: '查無人', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 11:00', wls: [] });

  sandbox.RVformFillRender();
  const bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;

  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;

  assert(bodyHtml.indexOf('陳小美') >= 0, '渲染結果應包含陳小美');
  assert(bodyHtml.indexOf('查無人') >= 0, '渲染結果應包含查無人（待確認列）');
  assert(bodyHtml.indexOf("RVfollowupOpen('" + chenKey.replace(/'/g, "\\'") + "')") >= 0,
    '陳小美(對應到座位)那一列的操作欄應該要有開啟追蹤紀錄視窗的按鈕，且key要正確');
  const followupOpenCount = (bodyHtml.match(/RVfollowupOpen\(/g) || []).length;
  assert(followupOpenCount === 1,
    '這個情境裡只有陳小美對應得到座位，應該只出現1個追蹤紀錄按鈕(查無人那列不該有)，實際出現' + followupOpenCount + '個');
})();

// ---- Part 2：透過新按鈕打開的追蹤紀錄視窗，要能看到填表前的歷史、也能
//      送出新的一筆（已填表的人身上）----
(function () {
  const sandbox = makeSandbox();
  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;

  // 模擬填表前，門市老師已經追蹤過一次
  sandbox._rvAddFollowup('27S1', chenKey, '已傳Line訊息提醒，等待回覆');

  // 陳小美後來填表了（變成已填）
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });

  // 透過新加的「追蹤紀錄」按鈕打開視窗（已填表身上一樣能打開）
  sandbox.RVfollowupOpen(chenKey);
  let modalHtml = sandbox.document.getElementById('rv-followup-modal').innerHTML;
  assert(modalHtml.indexOf('已傳Line訊息提醒，等待回覆') >= 0,
    '已填表的陳小美打開追蹤紀錄視窗，應該要能看到填表前留下的追蹤歷程');

  // 在已填表的狀態下，送出一筆新的追蹤內容
  sandbox.document.getElementById('rv-followup-note').value = '已再次致電確認換班意願';
  sandbox.RVfollowupSubmit();
  const list = sandbox._rvGetFollowupList('27S1', chenKey);
  assert(list.length === 2, '已填表的人身上也應該能成功送出新的一筆追蹤紀錄');
  assert(list[1].note === '已再次致電確認換班意願', '新送出的追蹤內容要正確存入');
})();

// ---- Part 3：常用文字——預設值、新增、重複檢查、點選帶入、刪除、草稿保留 ----
(function () {
  const sandbox = makeSandbox();
  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;

  assert(JSON.stringify(sandbox._rvGetFollowupTemplates()) === JSON.stringify(['已訊息通知', '已訊息確認']),
    '還沒自己設定過常用文字時，預設應該是「已訊息通知」「已訊息確認」這兩句');

  sandbox.RVfollowupOpen(chenKey);
  let modalHtml = sandbox.document.getElementById('rv-followup-modal').innerHTML;
  assert(modalHtml.indexOf('已訊息通知') >= 0 && modalHtml.indexOf('已訊息確認') >= 0,
    '追蹤紀錄視窗裡應該要看到這兩個預設常用文字的快速選擇按鈕');
  assert(modalHtml.indexOf('新增常用文字') >= 0, '視窗裡應該要有新增常用文字的輸入框/按鈕');

  // 點選「已訊息通知」應該直接帶入文字框
  sandbox.RVfollowupUseTemplate(0);
  assert(sandbox.document.getElementById('rv-followup-note').value === '已訊息通知',
    '點選常用文字應該直接把內容帶入下面的追蹤內容文字框');

  // 先在文字框打一半草稿，再去新增一個常用文字——草稿不應該被洗掉
  sandbox.document.getElementById('rv-followup-note').value = '打到一半的草稿';
  sandbox.document.getElementById('rv-followup-tpl-new').value = '已協助安排候補';
  sandbox.RVfollowupAddTemplate();
  assert(sandbox._rvGetFollowupTemplates().indexOf('已協助安排候補') >= 0,
    '新增的常用文字應該要存進清單裡');
  modalHtml = sandbox.document.getElementById('rv-followup-modal').innerHTML;
  assert(modalHtml.indexOf('已協助安排候補') >= 0, '視窗重畫後應該要看到剛新增的常用文字按鈕');
  assert(sandbox.document.getElementById('rv-followup-note').value === '打到一半的草稿',
    '新增常用文字、視窗重畫之後，使用者打到一半還沒送出的草稿內容不應該被洗掉');

  // 新增重複的常用文字要擋下來，不能出現兩個一樣的
  const beforeCount = sandbox._rvGetFollowupTemplates().length;
  sandbox.document.getElementById('rv-followup-tpl-new').value = '已協助安排候補';
  sandbox.RVfollowupAddTemplate();
  assert(sandbox._rvGetFollowupTemplates().length === beforeCount,
    '新增已經存在的常用文字應該要擋下來，不能重複加入');
  assert(sandbox._lastAlert && sandbox._lastAlert.indexOf('已經存在') >= 0,
    '新增重複的常用文字應該跳出提醒');

  // 刪除常用文字：確認後應該真的移除
  const idxToRemove = sandbox._rvGetFollowupTemplates().indexOf('已協助安排候補');
  sandbox._confirmReturn = true;
  sandbox.RVfollowupRemoveTemplate(idxToRemove);
  assert(sandbox._rvGetFollowupTemplates().indexOf('已協助安排候補') < 0,
    '確認刪除後，這個常用文字應該從清單裡移除');

  // 刪除常用文字但取消確認：不應該真的移除
  const beforeCancel = sandbox._rvGetFollowupTemplates().slice();
  sandbox._confirmReturn = false;
  sandbox.RVfollowupRemoveTemplate(0);
  assert(JSON.stringify(sandbox._rvGetFollowupTemplates()) === JSON.stringify(beforeCancel),
    '取消刪除確認視窗時，常用文字清單不應該變動');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
