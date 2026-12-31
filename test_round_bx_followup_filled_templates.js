// Round BX：Kelvin提出的追蹤紀錄相關需求，這個測試檔隨著設計演進被更新
// 了兩次：
// 1) (原始需求) 已填表的人原本沒辦法留追蹤紀錄，要讓他們也能用——這部分
//    後來發展出filled旗標機制(_rvRosterKeyIsFilled/_rvAddFollowup第4個
//    參數)，另外用test_round_by_confirm_status_filter.js驗證。
// 2) (2026-12-30最新需求) 「追蹤歷程（填表後）」的編輯（新增追蹤紀錄）
//    直接搬進「編輯填表資料」視窗最下面，不要再另外開一個獨立的「追蹤
//    紀錄」視窗；已填表列最左邊原本單獨的「追蹤紀錄」按鈕拿掉（點整列
//    本來就會開編輯填表資料視窗）；如果這個人也有「填表前」的追蹤歷程，
//    一樣顯示在最下面、在「填表後」上面。
// 常用文字功能（點選帶入/新增/刪除/草稿保留）跟著一起搬進這個新的嵌入式
// 區塊(RVeditFollowupRender/RVeditFollowupSubmit/RVeditFollowupUseTemplate/
// RVeditFollowupAddTemplate/RVeditFollowupRemoveTemplate)，不是直接刪掉。
//
// 這個測試檔驗證：
// 1) 已填表列的操作欄不應該再出現「追蹤紀錄」按鈕（不管對不對得到座位）
// 2) 點開已填表學員的「編輯填表資料」視窗，最下面要能看到填表前留下的
//    追蹤歷程(唯讀)，而且下面緊接著一個可以直接新增「填表後」追蹤紀錄
//    的完整區塊（送出之後filled要正確記成true，不用呼叫端自己判斷）
// 3) 常用文字的新增/刪除/點選帶入/草稿保留，都要能在這個新的嵌入式區塊
//    裡正常運作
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
  const els = {};
  sandbox._els = els;
  function makeClassList() {
    const set = {};
    return { add: (c) => { set[c] = true; }, remove: (c) => { delete set[c]; }, contains: (c) => !!set[c] };
  }
  sandbox.document = {
    getElementById: (id) => {
      if (!els[id]) els[id] = { value: '', style: {}, textContent: '', innerHTML: '', classList: makeClassList(), focus() {} };
      return els[id];
    },
    createElement: () => ({ style: {}, className: '', appendChild() {}, classList: makeClassList() }),
    body: { appendChild: (el) => { els['rv-edit-modal'] = el; } },
    activeElement: null,
    querySelectorAll: () => []
  };
  // 2026-12-31新增：RVeditFollowupSubmit()現在送出成功後會呼叫真正的
  // RVstuEditSave()把視窗關閉並存檔，這裡把RVstuEditSave()內部會用到、
  // 但跟這個測試驗證重點無關的幾個全域存檔/重繪函式做成no-op，避免
  // 測試需要額外extract一大串不相關的依賴（_rvSaveRaw寫localStorage、
  // RVrebuildDups/RVbuildWL/RVstuRender則是劃位試排相關的重繪，這個
  // 測試不驗證那些畫面）
  sandbox._rvSaveRaw = function () {};
  sandbox.RVrebuildDups = function () {};
  sandbox.RVbuildWL = function () {};
  sandbox.RVstuRender = function () {};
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
    extractFn('_rvRosterKeyIsFilled') + '\n' +
    extractFn('_rvFollowupHasPostFill') + '\n' +
    extractFn('_rvFollowupTemplateKey') + '\n' +
    extractFn('_rvGetFollowupTemplates') + '\n' +
    extractFn('_rvSetFollowupTemplates') + '\n' +
    extractFn('RVformFillRender') + '\n' +
    extractFn('RVgetRawEntry') + '\n' +
    extractFn('_rvEditOpenCommon') + '\n' +
    extractFn('RVstuEditOpen') + '\n' +
    extractFn('RVstuEditRender') + '\n' +
    extractFn('RVeditFollowupRender') + '\n' +
    extractFn('RVeditFollowupSubmit') + '\n' +
    extractFn('_rvEditFollowupKeepDraftThenRerender') + '\n' +
    extractFn('RVeditFollowupUseTemplate') + '\n' +
    extractFn('RVeditFollowupAddTemplate') + '\n' +
    extractFn('RVeditFollowupRemoveTemplate') + '\n' +
    extractFn('RVstuEditSave') + '\n';
  vm.runInContext(code, sandbox);
  return sandbox;
}

// ---- Part 1：已填表列的操作欄不應該再出現「追蹤紀錄」按鈕（2026-12-30
// 拿掉：新增/編輯「填表後」追蹤紀錄已經搬進編輯填表資料視窗最下面，點
// 整列本來就會開那個視窗，不需要再重複一個按鈕） ----
(function () {
  const sandbox = makeSandbox();
  // 陳小美：對應到正式生名單座位，已填原班續報
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });
  // 查無人：填了表，但姓名完全對不到正式生名單裡任何一個座位（待確認列）
  sandbox.RV_RAW.push({ name: '查無人', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 11:00', wls: [] });

  sandbox.RVformFillRender();
  const bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;

  assert(bodyHtml.indexOf('陳小美') >= 0, '渲染結果應包含陳小美');
  assert(bodyHtml.indexOf('查無人') >= 0, '渲染結果應包含查無人（待確認列）');
  assert(bodyHtml.indexOf('RVfollowupOpen(') < 0,
    '已填表列(不管對不對得到座位)的操作欄都不應該再出現開啟追蹤紀錄視窗的按鈕：' + bodyHtml);
  assert(bodyHtml.indexOf('追蹤紀錄</button>') < 0,
    '已填表列不應該再有「追蹤紀錄」字樣的按鈕');
  // 點整列本來就會開「編輯填表資料」視窗(RVstuEditOpen)，這個行為維持不變
  assert(bodyHtml.indexOf("RVstuEditOpen('陳小美'") >= 0,
    '點陳小美這一整列應該要能開啟「編輯填表資料」視窗，這個行為沒有被拿掉');
})();

// ---- Part 2：已填表學員的「編輯填表資料」視窗，最下面要能看到填表前的
// 歷史(唯讀)，緊接著一個可以直接新增「填表後」追蹤紀錄的完整區塊，送出
// 後filled要自動正確記成true ----
(function () {
  const sandbox = makeSandbox();
  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;

  // 模擬填表前，門市老師已經追蹤過一次（filled:false）
  sandbox._rvAddFollowup('27S1', chenKey, '已傳Line訊息提醒，等待回覆', false);

  // 陳小美後來填表了（變成已填）
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });

  // 點這一列開啟「編輯填表資料」視窗
  sandbox.RVstuEditOpen('陳小美', '2026-12-01 10:00');
  const editModalHtml = sandbox.document.getElementById('rv-edit-modal').innerHTML;
  assert(editModalHtml.indexOf('追蹤歷程（填表前）') >= 0,
    '編輯填表資料視窗最下面應該要看到「追蹤歷程（填表前）」區塊');
  assert(editModalHtml.indexOf('已傳Line訊息提醒，等待回覆') >= 0,
    '「填表前」區塊應該要看到填表前留下的追蹤歷程內容');
  assert(editModalHtml.indexOf('id="rv-edit-followup-postfill"') >= 0,
    '「填表前」底下應該緊接著一個「填表後」的容器(rv-edit-followup-postfill)');
  const idxPre = editModalHtml.indexOf('追蹤歷程（填表前）');
  const idxPostContainer = editModalHtml.indexOf('id="rv-edit-followup-postfill"');
  assert(idxPre >= 0 && idxPostContainer > idxPre,
    '「填表後」的容器應該要在「填表前」區塊下面，不是上面');
  // 整個編輯填表資料視窗不應該再殘留獨立的「追蹤紀錄」字樣視窗標題（那是
  // 舊的獨立視窗才有的，這裡已經是同一個視窗的一部分）
  assert(editModalHtml.indexOf('追蹤紀錄：') < 0,
    '編輯填表資料視窗不應該出現獨立追蹤紀錄視窗的標題字樣「追蹤紀錄：」');

  // RVstuEditRender()渲染時應該自動呼叫RVeditFollowupRender()把「填表後」
  // 容器的內容(目前還沒有任何filled:true的紀錄)渲染出來
  const postfillHtml = sandbox.document.getElementById('rv-edit-followup-postfill').innerHTML;
  assert(postfillHtml.indexOf('追蹤歷程（填表後）') >= 0, '「填表後」容器要顯示自己的標題');
  assert(postfillHtml.indexOf('尚無追蹤紀錄') >= 0, '目前還沒有任何填表後的追蹤紀錄時，應該顯示「尚無追蹤紀錄」');
  assert(postfillHtml.indexOf('id="rv-edit-followup-note"') >= 0, '應該要有輸入框可以直接新增追蹤內容');
  assert(postfillHtml.indexOf('已傳Line訊息提醒，等待回覆') < 0,
    '「填表後」容器不應該把「填表前」的紀錄也顯示進來，兩組要分開');

  // 送出一筆新的追蹤內容（已填表的狀態下）
  sandbox.document.getElementById('rv-edit-followup-note').value = '已再次致電確認換班意願';
  sandbox.RVeditFollowupSubmit();
  const list = sandbox._rvGetFollowupList('27S1', chenKey);
  assert(list.length === 2, '送出後應該查得到2筆（填表前1筆+這次新送出的1筆）');
  assert(list[1].note === '已再次致電確認換班意願', '新送出的追蹤內容要正確存入');
  assert(list[1].filled === true,
    '在「編輯填表資料」視窗（已填表的情境）送出追蹤紀錄，應該自動記錄filled:true，實際：' + JSON.stringify(list[1]));

  // 2026-12-31新增：Kelvin反映在「編輯填表資料」視窗裡送出追蹤紀錄之後，
  // 視窗應該直接關閉，不需要使用者再多按一次「關閉」或「儲存」——送出的
  // 內容已經確認存進_rvGetFollowupList（上面的list/list[1]斷言），這裡
  // 改成驗證視窗確實被關閉，而不是檢查已經關閉的視窗裡小容器的畫面內容
  assert(!sandbox.document.getElementById('rv-edit-modal').classList.contains('open'),
    '在「編輯填表資料」視窗裡送出追蹤紀錄成功後，視窗應該直接關閉');
})();

// ---- Part 3：常用文字——預設值、新增、重複檢查、點選帶入、刪除、草稿
// 保留，這些都要能在新的嵌入式區塊(rv-edit-followup-postfill)裡正常運作 ----
(function () {
  const sandbox = makeSandbox();
  const roster = sandbox._rvBuildFormalRoster();
  const chenKey = roster.find(r => r.name === '陳小美').key;
  sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: [] });

  assert(JSON.stringify(sandbox._rvGetFollowupTemplates()) === JSON.stringify(['已訊息通知', '已訊息確認']),
    '還沒自己設定過常用文字時，預設應該是「已訊息通知」「已訊息確認」這兩句');

  sandbox.RVstuEditOpen('陳小美', '2026-12-01 10:00');
  let postfillHtml = sandbox.document.getElementById('rv-edit-followup-postfill').innerHTML;
  assert(postfillHtml.indexOf('已訊息通知') >= 0 && postfillHtml.indexOf('已訊息確認') >= 0,
    '「填表後」區塊裡應該要看到這兩個預設常用文字的快速選擇按鈕');
  assert(postfillHtml.indexOf('新增常用文字') >= 0, '區塊裡應該要有新增常用文字的輸入框/按鈕');

  // 點選「已訊息通知」應該直接帶入文字框
  sandbox.RVeditFollowupUseTemplate(0);
  assert(sandbox.document.getElementById('rv-edit-followup-note').value === '已訊息通知',
    '點選常用文字應該直接把內容帶入下面的追蹤內容文字框');

  // 先在文字框打一半草稿，再去新增一個常用文字——草稿不應該被洗掉
  sandbox.document.getElementById('rv-edit-followup-note').value = '打到一半的草稿';
  sandbox.document.getElementById('rv-edit-followup-tpl-new').value = '已協助安排候補';
  sandbox.RVeditFollowupAddTemplate();
  assert(sandbox._rvGetFollowupTemplates().indexOf('已協助安排候補') >= 0,
    '新增的常用文字應該要存進清單裡');
  postfillHtml = sandbox.document.getElementById('rv-edit-followup-postfill').innerHTML;
  assert(postfillHtml.indexOf('已協助安排候補') >= 0, '區塊重畫後應該要看到剛新增的常用文字按鈕');
  assert(sandbox.document.getElementById('rv-edit-followup-note').value === '打到一半的草稿',
    '新增常用文字、區塊重畫之後，使用者打到一半還沒送出的草稿內容不應該被洗掉');

  // 新增重複的常用文字要擋下來，不能出現兩個一樣的
  const beforeCount = sandbox._rvGetFollowupTemplates().length;
  sandbox.document.getElementById('rv-edit-followup-tpl-new').value = '已協助安排候補';
  sandbox.RVeditFollowupAddTemplate();
  assert(sandbox._rvGetFollowupTemplates().length === beforeCount,
    '新增已經存在的常用文字應該要擋下來，不能重複加入');
  assert(sandbox._lastAlert && sandbox._lastAlert.indexOf('已經存在') >= 0,
    '新增重複的常用文字應該跳出提醒');

  // 刪除常用文字：確認後應該真的移除
  const idxToRemove = sandbox._rvGetFollowupTemplates().indexOf('已協助安排候補');
  sandbox._confirmReturn = true;
  sandbox.RVeditFollowupRemoveTemplate(idxToRemove);
  assert(sandbox._rvGetFollowupTemplates().indexOf('已協助安排候補') < 0,
    '確認刪除後，這個常用文字應該從清單裡移除');

  // 刪除常用文字但取消確認：不應該真的移除
  const beforeCancel = sandbox._rvGetFollowupTemplates().slice();
  sandbox._confirmReturn = false;
  sandbox.RVeditFollowupRemoveTemplate(0);
  assert(JSON.stringify(sandbox._rvGetFollowupTemplates()) === JSON.stringify(beforeCancel),
    '取消刪除確認視窗時，常用文字清單不應該變動');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
