// Round DN：正式生名單新增「編輯」「刪除」功能
// Kelvin反映：26S3西屯有4位學員學期中退費，正式生名單人數跟當初上傳的Excel
// 已經不一樣，需要能手動編輯或刪除學員，刪除後「帶入原班學員」到27S1續報
// 才會正確（不會再帶到已經退費離開的人）。這個測試檔驗證：
// 1) 正式生列表(#formal-body)的表頭多了「操作」欄，每列有「編輯」「刪除」按鈕
// 2) 新增的「編輯學員」Modal(#stu-edit-modal)存在，有姓名/家長/電話/生日/特殊生欄位
// 3) stuDeleteConfirm()：
//    - confirm()顯示的訊息包含學員姓名、館別、星期時段班別
//    - 使用者取消：SEAT_X/SEAT_B、SLOTS_X/SLOTS_B都不會被動到，cmSaveLocal
//      不會被呼叫
//    - 使用者確認：從SEAT_X(或SEAT_B)裡面對應那一筆被移除(splice)，同時
//      SLOTS_X(或SLOTS_B)裡對應班次、對應座位的學員被改成空位(empty:true,
//      name:'')，但座位的order保留，其他座位不受影響；呼叫cmSaveLocal()跟
//      window._spForceSync()
//    - 找不到對應資料時(資料已經被其他操作異動過)：顯示錯誤alert，不會丟
//      例外
// 4) stuEditSave()：
//    - 修改姓名/家長/電話/生日/特殊生後儲存，SEAT_X(或SEAT_B)對應那筆的
//      欄位要更新
//    - 對應SLOTS_X(或SLOTS_B)座位的name、special也要跟著更新(SLOTS座位沒有
//      parent/phone/dob欄位，所以只同步name+special)
//    - 呼叫cmSaveLocal()跟window._spForceSync()
// 5) 北屯館(SEAT_B/SLOTS_B)也要能正確操作，不會誤用西屯館的陣列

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

// ── 1) 靜態 HTML 檢查 ──
const headerMatch = /<th>班別・老師<\/th><th>時段<\/th><th>生日<\/th><th>歷史<\/th><th>操作<\/th>/.exec(html);
assert(!!headerMatch, '正式生列表表頭應該要有「操作」欄');

const modalMatch = /<div class="mgmt-ov" id="stu-edit-modal">[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/.exec(html);
assert(!!modalMatch, '#stu-edit-modal 應該存在');
assert(html.indexOf('id="stu-edit-name"') >= 0, '編輯 Modal 應該有姓名欄位');
assert(html.indexOf('id="stu-edit-parent"') >= 0, '編輯 Modal 應該有家長欄位');
assert(html.indexOf('id="stu-edit-phone"') >= 0, '編輯 Modal 應該有電話欄位');
assert(html.indexOf('id="stu-edit-dob"') >= 0, '編輯 Modal 應該有生日欄位');
assert(html.indexOf('id="stu-edit-special"') >= 0, '編輯 Modal 應該有特殊生勾選框');
assert(html.indexOf('onclick="stuEditOpen(') >= 0, '每列應該有呼叫 stuEditOpen 的編輯按鈕');
assert(html.indexOf('onclick="stuDeleteConfirm(') >= 0, '每列應該有呼叫 stuDeleteConfirm 的刪除按鈕');

// ── 2) 行為測試：sandbox ──
const vm = require('vm');

function makeDomEl(initial) {
  return Object.assign({ value: '', checked: false, textContent: '', style: { display: 'none' } }, initial || {});
}

function makeSandbox() {
  const sandbox = {};
  sandbox.window = sandbox;

  sandbox.SEAT_X = [
    { order: '1', teacher: 'TC', day: '五', time: '10:40', cls: 'A', parent: '張媽媽', name: '張可柔', dob: '2020-01-01', phone: '0911', special: false, hall: '西屯' },
    { order: '2', teacher: 'TC', day: '五', time: '10:40', cls: 'A', parent: '張爸爸', name: '張可睿', dob: '2020-02-02', phone: '0922', special: false, hall: '西屯' },
    { order: '3', teacher: 'BN', day: '二', time: '09:30', cls: 'A', parent: '林媽媽', name: '林宇恩', dob: '2019-05-05', phone: '0933', special: false, hall: '西屯' }
  ];
  sandbox.SEAT_B = [
    { order: '10', teacher: 'JA', day: '六', time: '17:10', cls: 'F', parent: '夏爸爸', name: '夏睿宏', dob: '2018-03-03', phone: '0944', special: true, hall: '北屯' }
  ];
  sandbox.SLOTS_X = [
    { day: '五', time: '10:40', cls: 'A', teacher: 'TC', students: [
      { order: '1', name: '張可柔', special: false, upgrade: '', empty: false },
      { order: '2', name: '張可睿', special: false, upgrade: '', empty: false },
      { order: '9', name: '', special: false, upgrade: '', empty: true }
    ]},
    { day: '二', time: '09:30', cls: 'A', teacher: 'BN', students: [
      { order: '3', name: '林宇恩', special: false, upgrade: '', empty: false }
    ]}
  ];
  sandbox.SLOTS_B = [
    { day: '六', time: '17:10', cls: 'F', teacher: 'JA', students: [
      { order: '10', name: '夏睿宏', special: true, upgrade: '', empty: false }
    ]}
  ];

  sandbox._cmSaveLocalCalls = 0;
  sandbox.cmSaveLocal = function () { sandbox._cmSaveLocalCalls++; };

  sandbox._spForceSyncCalls = 0;
  sandbox._spForceSync = function () { sandbox._spForceSyncCalls++; return Promise.resolve({ ok: true }); };

  sandbox._confirmReturn = true;
  sandbox._confirmMsgs = [];
  sandbox.confirm = function (msg) { sandbox._confirmMsgs.push(msg); return sandbox._confirmReturn; };

  sandbox._alerts = [];
  sandbox.alert = function (msg) { sandbox._alerts.push(msg); };

  sandbox._els = {};
  ['stu-edit-name', 'stu-edit-parent', 'stu-edit-phone', 'stu-edit-dob'].forEach(function (id) {
    sandbox._els[id] = makeDomEl({ value: '' });
  });
  sandbox._els['stu-edit-special'] = makeDomEl({ checked: false });
  sandbox._els['stu-edit-info'] = makeDomEl({ textContent: '' });
  sandbox._els['stu-edit-err'] = makeDomEl({ textContent: '', style: { display: 'none' } });
  sandbox._els['stu-edit-modal'] = { classList: { _open: false, add: function(){ this._open = true; }, remove: function(){ this._open = false; } } };
  sandbox.document = {
    getElementById: function (id) { return sandbox._els[id] || null; }
  };

  sandbox._formalRenderCalls = 0;
  sandbox.formalRender = function () { sandbox._formalRenderCalls++; };

  sandbox.console = console;
  return sandbox;
}

function loadFns(sandbox) {
  const src = [
    extractFn('_stuFindSeatArr'),
    extractFn('_stuFindIndex'),
    extractFn('_stuFindSlotStudent'),
    extractFn('stuEditOpen'),
    extractFn('stuEditSave'),
    extractFn('stuDeleteConfirm')
  ].join('\n');
  vm.createContext(sandbox);
  vm.runInContext(src + '\nvar _formalRowData = _formalRowDataInit;', sandbox);
}

// ── 刪除：取消 ──
(function () {
  const sandbox = makeSandbox();
  sandbox._formalRowDataInit = sandbox.SEAT_X.slice(0, 2); // [張可柔, 張可睿]
  loadFns(sandbox);
  sandbox._confirmReturn = false;
  sandbox.stuDeleteConfirm(0);
  assert(sandbox._confirmMsgs.length === 1, '刪除前應該先 confirm()');
  assert(sandbox._confirmMsgs[0].indexOf('張可柔') >= 0, 'confirm 訊息應包含學員姓名');
  assert(sandbox._confirmMsgs[0].indexOf('西屯') >= 0, 'confirm 訊息應包含館別');
  assert(sandbox.SEAT_X.length === 3, '取消時 SEAT_X 不應該被異動');
  assert(sandbox.SLOTS_X[0].students[0].name === '張可柔', '取消時 SLOTS_X 不應該被異動');
  assert(sandbox._cmSaveLocalCalls === 0, '取消時不應該呼叫 cmSaveLocal');
  assert(sandbox._spForceSyncCalls === 0, '取消時不應該呼叫 _spForceSync');
})();

// ── 刪除：確認，西屯館 ──
(function () {
  const sandbox = makeSandbox();
  sandbox._formalRowDataInit = sandbox.SEAT_X.slice(0, 2);
  loadFns(sandbox);
  sandbox._confirmReturn = true;
  sandbox.stuDeleteConfirm(0); // 刪除張可柔
  assert(sandbox.SEAT_X.length === 2, '確認刪除後 SEAT_X 應該少一筆');
  assert(!sandbox.SEAT_X.some(function (s) { return s.name === '張可柔'; }), '張可柔應該已經從 SEAT_X 移除');
  assert(sandbox.SEAT_X.some(function (s) { return s.name === '張可睿'; }), '張可睿不應該被誤刪');
  const slot = sandbox.SLOTS_X[0];
  assert(slot.students[0].empty === true && slot.students[0].name === '', '張可柔在 SLOTS_X 對應座位應該變成空位');
  assert(slot.students[0].order === '1', '變成空位後 order 應該保留');
  assert(slot.students[1].name === '張可睿' && slot.students[1].empty === false, '張可睿的座位不應該被動到');
  assert(sandbox.SLOTS_X[1].students[0].name === '林宇恩', '其他班次(週二09:30)不應該被動到');
  assert(sandbox._cmSaveLocalCalls === 1, '確認刪除後應該呼叫一次 cmSaveLocal');
  assert(sandbox._spForceSyncCalls === 1, '確認刪除後應該呼叫一次 _spForceSync');
  assert(sandbox._alerts.length === 1 && sandbox._alerts[0].indexOf('張可柔') >= 0, '應該顯示包含姓名的完成訊息');
})();

// ── 刪除：北屯館 ──
(function () {
  const sandbox = makeSandbox();
  sandbox._formalRowDataInit = sandbox.SEAT_B.slice();
  loadFns(sandbox);
  sandbox._confirmReturn = true;
  sandbox.stuDeleteConfirm(0); // 刪除夏睿宏(北屯)
  assert(sandbox.SEAT_B.length === 0, '北屯館刪除應該動到 SEAT_B 而不是 SEAT_X');
  assert(sandbox.SEAT_X.length === 3, '北屯館刪除不應該動到 SEAT_X');
  assert(sandbox.SLOTS_B[0].students[0].empty === true, '北屯館對應 SLOTS_B 座位應該變空位');
})();

// ── 刪除：SEAT的order(整張名單全域序號)跟SLOTS同一個學員的order(班次內座位號)
// 數字根本不一樣時，仍然要能正確找到並清空SLOTS裡的座位 ──
// (真實案例：Kelvin在26S3刪除「童宸浩」，正式生名單(SEAT)裡消失了，但劃位表
// (SLOTS)裡還在，導致27S1帶入原班學員時還是帶到他——原因就是原本比對邏輯
// 會順便比對order，但SEAT_X的order是"312"這種全域序號，SLOTS_X同一人的
// order卻是這一班裡面第幾個座位(例如4)，兩個數字天生就對不起來)
(function () {
  const sandbox = makeSandbox();
  sandbox.SEAT_X.push({ order: '312', teacher: 'KI', day: '六', time: '16:20', cls: 'C', parent: '童爸爸', name: '童宸浩', dob: '', phone: '', special: false, hall: '西屯' });
  sandbox.SLOTS_X.push({ day: '六', time: '16:20', cls: 'C', teacher: 'KI', students: [
    { order: 1, name: '林永恩', special: false, upgrade: '', empty: false },
    { order: 2, name: '薛予妧', special: false, upgrade: '', empty: false },
    { order: 3, name: '王芝穎', special: false, upgrade: '', empty: false },
    { order: 4, name: '童宸浩', special: false, upgrade: '', empty: false }
  ]});
  sandbox._formalRowDataInit = [sandbox.SEAT_X[sandbox.SEAT_X.length - 1]];
  loadFns(sandbox);
  sandbox._confirmReturn = true;
  sandbox.stuDeleteConfirm(0);
  assert(!sandbox.SEAT_X.some(function (s) { return s.name === '童宸浩'; }), '童宸浩應該已經從SEAT_X移除');
  const slot = sandbox.SLOTS_X[sandbox.SLOTS_X.length - 1];
  const seat4 = slot.students.find(function (s) { return s.order === 4; });
  assert(seat4.empty === true && seat4.name === '', '即使order對不起來(SEAT是312、SLOTS是4)，童宸浩在SLOTS_X裡的座位也應該被正確清空');
  assert(slot.students.find(function (s) { return s.order === 1; }).name === '林永恩', '其他座位不應該被誤刪');
  assert(sandbox._alerts[sandbox._alerts.length - 1].indexOf('並已從班級管理對應班次移除') >= 0, '應該顯示「並已從班級管理對應班次移除」，而不是「找不到對應已排班次」');
})();

// ── 刪除：找不到對應資料(資料已被其他操作異動過) ──
(function () {
  const sandbox = makeSandbox();
  sandbox._formalRowDataInit = [{ order: '999', teacher: 'ZZ', day: '一', time: '00:00', cls: 'Z', name: '不存在的人', hall: '西屯' }];
  loadFns(sandbox);
  sandbox._confirmReturn = true;
  let threw = false;
  try { sandbox.stuDeleteConfirm(0); } catch (e) { threw = true; }
  assert(!threw, '找不到對應資料時不應該丟出例外');
  assert(sandbox._alerts.length === 1 && sandbox._alerts[0].indexOf('找不到') >= 0, '應該顯示「找不到」的錯誤訊息');
  assert(sandbox._cmSaveLocalCalls === 0, '找不到資料時不應該呼叫 cmSaveLocal');
})();

// ── 編輯：修改姓名/家長/電話/生日/特殊生，西屯館 ──
(function () {
  const sandbox = makeSandbox();
  sandbox._formalRowDataInit = sandbox.SEAT_X.slice(0, 2);
  loadFns(sandbox);
  sandbox.stuEditOpen(0); // 開啟張可柔
  assert(sandbox._els['stu-edit-name'].value === '張可柔', 'Modal 應該預先帶入目前姓名');
  assert(sandbox._els['stu-edit-info'].textContent.indexOf('西屯') >= 0, 'Modal 說明應該包含館別資訊');
  assert(sandbox._els['stu-edit-modal'].classList._open === true, '應該要打開 Modal');

  sandbox._els['stu-edit-name'].value = '張可柔改名';
  sandbox._els['stu-edit-parent'].value = '張媽媽改';
  sandbox._els['stu-edit-phone'].value = '0900000000';
  sandbox._els['stu-edit-dob'].value = '2020-01-02';
  sandbox._els['stu-edit-special'].checked = true;
  sandbox.stuEditSave();

  const seatEntry = sandbox.SEAT_X.find(function (s) { return s.order === '1'; });
  assert(seatEntry.name === '張可柔改名', 'SEAT_X 姓名應該被更新');
  assert(seatEntry.parent === '張媽媽改', 'SEAT_X 家長應該被更新');
  assert(seatEntry.phone === '0900000000', 'SEAT_X 電話應該被更新');
  assert(seatEntry.dob === '2020-01-02', 'SEAT_X 生日應該被更新');
  assert(seatEntry.special === true, 'SEAT_X 特殊生應該被更新');

  const slotStudent = sandbox.SLOTS_X[0].students[0];
  assert(slotStudent.name === '張可柔改名', 'SLOTS_X 對應座位的 name 應該同步更新');
  assert(slotStudent.special === true, 'SLOTS_X 對應座位的 special 應該同步更新');

  assert(sandbox._cmSaveLocalCalls === 1, '儲存後應該呼叫一次 cmSaveLocal');
  assert(sandbox._spForceSyncCalls === 1, '儲存後應該呼叫一次 _spForceSync');
  assert(sandbox._formalRenderCalls === 1, '儲存後應該重新呼叫 formalRender() 刷新畫面');
  assert(sandbox._els['stu-edit-modal'].classList._open === false, '儲存後應該關閉 Modal');
})();

// ── 編輯：姓名空白應該擋下來 ──
(function () {
  const sandbox = makeSandbox();
  sandbox._formalRowDataInit = sandbox.SEAT_X.slice(0, 1);
  loadFns(sandbox);
  sandbox.stuEditOpen(0);
  sandbox._els['stu-edit-name'].value = '   ';
  sandbox.stuEditSave();
  assert(sandbox.SEAT_X[0].name === '張可柔', '姓名空白時不應該真的儲存');
  assert(sandbox._cmSaveLocalCalls === 0, '姓名空白時不應該呼叫 cmSaveLocal');
  assert(sandbox._els['stu-edit-err'].style.display === 'block', '應該顯示錯誤訊息');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
