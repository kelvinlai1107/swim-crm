// Round AJ：劃位試排的班級空位可以直接用「+」新增新生（不用等候補拖曳/
// SurveyCake），只需要先輸入姓名，並標記狀態底色（新生/待確認新生/聯絡中
// 新生，顏色對照Kelvin提供的Excel色標說明）。按下「儲存」要立刻同步寫進
// 正式生名單(SEAT_X/SEAT_B)；點已存在的新生列可以改狀態、改名或移除。
var fs = require('fs');
var html = fs.readFileSync(__dirname + '/index.html', 'utf8');

function extractFn(name){
  var re = new RegExp('function ' + name + '\\s*\\(');
  var m = re.exec(html);
  if(!m) throw new Error('function not found: ' + name);
  var start = m.index;
  var braceStart = html.indexOf('{', start);
  var depth = 0, i = braceStart;
  for(; i < html.length; i++){
    if(html[i] === '{') depth++;
    else if(html[i] === '}'){ depth--; if(depth === 0) break; }
  }
  return html.slice(start, i + 1);
}
function extractVar(name){
  var re = new RegExp('var ' + name + ' = \\{[\\s\\S]*?\\n\\};');
  var m = re.exec(html);
  if(!m) throw new Error('var not found: ' + name);
  return m[0];
}

var passed = 0, failed = 0;
function assertEq(actual, expected, msg){
  var a = JSON.stringify(actual), e = JSON.stringify(expected);
  if(a === e){ passed++; }
  else { failed++; console.log('FAIL: ' + msg + '\n  expected: ' + e + '\n  actual:   ' + a); }
}
function assertTrue(cond, msg){
  if(cond){ passed++; } else { failed++; console.log('FAIL: ' + msg); }
}

global.window = global;
var calls = [];
global.alert = function(msg){ calls.push('alert:' + msg); };
global.confirm = function(){ return true; };
global.cmSaveLocal = function(){ calls.push('cmSaveLocal'); };
global.formalGridRender = function(){ calls.push('formalGridRender'); };
global.RVtrialRender = function(){ calls.push('RVtrialRender'); };
global._trialDedupedByName = function(){ return global._dedupMock || {}; };
global._trialDedupedByNameForSeat = function(){ return global._dedupMock || {}; };

var elMap = {};
function makeFakeEl(){ return { classList: { add: function(){}, remove: function(){} }, innerHTML: '', value: '' }; }
global.document = {
  getElementById: function(id){ if(!elMap[id]) elMap[id] = makeFakeEl(); return elMap[id]; },
  createElement: function(){ return makeFakeEl(); },
  body: { appendChild: function(){} }
};

eval(extractVar('RV_TRIAL_NEW_STATUS'));
eval(extractFn('RVtrialAddNewOpen'));
eval(extractFn('RVtrialAddNewClose'));
eval(extractFn('RVtrialAddNewSetStatus'));
eval(extractFn('RVtrialAddNewRender'));
eval(extractFn('RVtrialAddNewSave'));
eval(extractFn('RVtrialAddNewRemove'));

function makeSlot(day, time, cls, teacher, seatCount){
  var students = [];
  for(var i = 0; i < seatCount; i++) students.push({order:i+1, name:'', special:false, upgrade:'', empty:true});
  return {day:day, time:time, cls:cls, teacher:teacher, students:students};
}

// ---- 色標對照 Kelvin 提供的圖片（新生/待確認新生/聯絡中新生）----
assertEq(RV_TRIAL_NEW_STATUS.new.bg, '#C6E0B4', '新生底色要對到附圖的淺綠');
assertEq(RV_TRIAL_NEW_STATUS.pending.bg, '#00FF00', '待確認新生底色要對到附圖的亮綠');
assertEq(RV_TRIAL_NEW_STATUS.contacting.bg, '#FFFF00', '聯絡中新生底色要對到附圖的黃色');

// ---- Case 1：空位按「+」開啟新增視窗，預設狀態是「新生」----
(function(){
  var slot = makeSlot('二', '09:30', 'A', 'CP', 2);
  global.SLOTS_X = [slot];
  global.SLOTS_B = [];
  calls = [];
  RVtrialAddNewOpen('X', 0, 0);
  assertTrue(global._trialAddNewIsNew === true, 'Case1: 空位開啟時應該標記成「新增」而不是「編輯」');
  assertEq(global._trialAddNewTarget, {hall:'X', slotIdx:0, seatIdx:0}, 'Case1: target 要記錄正確的 hall/slotIdx/seatIdx');
  assertEq(global._trialAddNewDraft, {name:'', status:'new'}, 'Case1: 草稿預設姓名空白、狀態是新生');
})();

// ---- Case 2：輸入姓名、選「待確認新生」後儲存——要立刻同步寫進
// sl.students 跟 SEAT_X，不用等任何「轉正式」按鈕 ----
(function(){
  var slot = makeSlot('二', '09:30', 'A', 'CP', 2);
  global.SLOTS_X = [slot];
  global.SLOTS_B = [];
  global.SEAT_X = [];
  global.SEAT_B = [];
  calls = [];
  RVtrialAddNewOpen('X', 0, 1);
  RVtrialAddNewSetStatus('pending');
  document.getElementById('rv-addnew-name').value = '王小美';
  RVtrialAddNewSave();

  var seat = slot.students[1];
  assertTrue(seat.empty === false, 'Case2: 座位要變成非空');
  assertEq(seat.name, '王小美', 'Case2: 座位姓名要寫入');
  assertEq(seat._trial, 'new', 'Case2: 座位要標記成_trial=new');
  assertEq(seat._newStatus, 'pending', 'Case2: 座位狀態要存成待確認新生');
  assertEq(global.SEAT_X.length, 1, 'Case2: 要立刻同步新增一筆到SEAT_X(正式生名單)，不是等轉正式才寫入');
  var rec = global.SEAT_X[0];
  assertEq(rec.name, '王小美', 'Case2: SEAT_X紀錄姓名要對');
  assertEq(rec.hall, '西屯', 'Case2: SEAT_X紀錄館別要對');
  assertEq(rec.day, '二', 'Case2: SEAT_X紀錄星期要對');
  assertEq(rec.time, '09:30', 'Case2: SEAT_X紀錄時段要對');
  assertEq(rec.cls, 'A', 'Case2: SEAT_X紀錄班別要對');
  assertEq(rec.teacher, 'CP', 'Case2: SEAT_X紀錄老師要對');
  assertEq(rec.order, '2', 'Case2: SEAT_X紀錄座位序要對（跟sl.students[1].order一致）');
  assertEq(rec.new_status, 'pending', 'Case2: SEAT_X紀錄也要帶狀態，方便正式生名單顯示色標');
  assertTrue(calls.indexOf('cmSaveLocal') !== -1, 'Case2: 要呼叫cmSaveLocal存檔');
  assertTrue(calls.indexOf('formalGridRender') !== -1, 'Case2: 要刷新班級管理畫面，避免兩邊顯示不同步');
})();

// ---- Case 3：姓名沒填就按儲存，要擋下來、不能寫入空白姓名的紀錄 ----
(function(){
  var slot = makeSlot('三', '15:00', 'B', 'MA', 1);
  global.SLOTS_X = [slot];
  global.SLOTS_B = [];
  global.SEAT_X = [];
  global.SEAT_B = [];
  calls = [];
  RVtrialAddNewOpen('X', 0, 0);
  document.getElementById('rv-addnew-name').value = '   ';
  RVtrialAddNewSave();
  assertTrue(slot.students[0].empty === true, 'Case3: 姓名空白時不應該寫入座位');
  assertEq(global.SEAT_X.length, 0, 'Case3: 姓名空白時不應該新增SEAT_X紀錄');
  assertTrue(calls.some(function(c){ return c.indexOf('alert:') === 0; }), 'Case3: 應該跳提示要求輸入姓名');
})();

// ---- Case 4：點一筆已經存在的「新生」列，要走編輯模式（isNew=false），
// 草稿帶出目前的姓名跟狀態 ----
(function(){
  var slot = makeSlot('四', '16:20', 'C', 'Lisa', 1);
  slot.students[0] = {order:1, name:'陳小華', special:false, upgrade:'', empty:false, _trial:'new', _newStatus:'contacting'};
  global.SLOTS_X = [slot];
  global.SLOTS_B = [];
  global.SEAT_X = [{order:'1', teacher:'Lisa', day:'四', time:'16:20', cls:'C', parent:'', name:'陳小華', dob:'', total_s:'', seasons:'', phone:'', special:false, upgrade:'', hall:'西屯', new_status:'contacting'}];
  global.SEAT_B = [];
  RVtrialAddNewOpen('X', 0, 0);
  assertTrue(global._trialAddNewIsNew === false, 'Case4: 已有資料的座位應該走編輯模式');
  assertEq(global._trialAddNewDraft, {name:'陳小華', status:'contacting'}, 'Case4: 草稿要帶出目前的姓名跟狀態');

  // ---- 改名＋改狀態後儲存：應該更新同一筆SEAT_X紀錄，不是又新增一筆 ----
  calls = [];
  RVtrialAddNewSetStatus('new');
  document.getElementById('rv-addnew-name').value = '陳小華改名';
  RVtrialAddNewSave();
  assertEq(slot.students[0].name, '陳小華改名', 'Case4: 座位姓名要更新');
  assertEq(slot.students[0]._newStatus, 'new', 'Case4: 座位狀態要更新成新生');
  assertEq(global.SEAT_X.length, 1, 'Case4: 編輯既有紀錄不應該變成兩筆，要更新原本那一筆');
  assertEq(global.SEAT_X[0].name, '陳小華改名', 'Case4: SEAT_X紀錄姓名要同步更新');
  assertEq(global.SEAT_X[0].new_status, 'new', 'Case4: SEAT_X紀錄狀態要同步更新');
})();

// ---- Case 5：「移除」要把座位清回空位、並且把對應的SEAT_X紀錄刪掉 ----
(function(){
  var slot = makeSlot('五', '17:00', 'D', 'BN', 1);
  slot.students[0] = {order:1, name:'林小弟', special:false, upgrade:'', empty:false, _trial:'new', _newStatus:'new'};
  global.SLOTS_X = [slot];
  global.SLOTS_B = [];
  global.SEAT_X = [{order:'1', teacher:'BN', day:'五', time:'17:00', cls:'D', parent:'', name:'林小弟', dob:'', total_s:'', seasons:'', phone:'', special:false, upgrade:'', hall:'西屯', new_status:'new'}];
  global.SEAT_B = [];
  RVtrialAddNewOpen('X', 0, 0);
  calls = [];
  RVtrialAddNewRemove();
  assertTrue(slot.students[0].empty === true, 'Case5: 移除後座位要變回空位');
  assertEq(slot.students[0].name, '', 'Case5: 移除後座位姓名要清空');
  assertEq(slot.students[0]._trial, undefined, 'Case5: 移除後要清掉_trial標記');
  assertEq(global.SEAT_X.length, 0, 'Case5: 移除後要把對應的SEAT_X紀錄也刪掉，不留在正式生名單裡');
  assertTrue(calls.indexOf('cmSaveLocal') !== -1, 'Case5: 移除後要存檔');
})();

// ---- Case 6：regression — 輸入姓名後切換狀態，姓名不能被清空（切換狀態
// 會呼叫RVtrialAddNewRender()整個重畫視窗，姓名輸入框要保留使用者剛打的
// 字，不能被開啟視窗當下的舊草稿(通常是空字串)蓋掉）----
(function(){
  var slot = makeSlot('六', '09:00', 'E', 'KI', 1);
  global.SLOTS_X = [slot];
  global.SLOTS_B = [];
  global.SEAT_X = [];
  global.SEAT_B = [];
  RVtrialAddNewOpen('X', 0, 0);
  document.getElementById('rv-addnew-name').value = '王小美';
  RVtrialAddNewSetStatus('pending');
  var modalHtml = document.getElementById('rv-addnew-modal').innerHTML;
  assertTrue(modalHtml.indexOf('value="王小美"') >= 0, 'Case6: 輸入姓名後切換狀態，重畫視窗後姓名不應該被清空');
  assertEq(window._trialAddNewDraft.name, '王小美', 'Case6: 草稿裡的姓名也要同步更新，不能維持舊的空字串');

  // 切換第二次狀態，姓名還是要維持住
  RVtrialAddNewSetStatus('contacting');
  var modalHtml2 = document.getElementById('rv-addnew-modal').innerHTML;
  assertTrue(modalHtml2.indexOf('value="王小美"') >= 0, 'Case6b: 連續切換第二次狀態，姓名還是不能被清空');

  // 最後存檔，確認姓名真的有存進去（不是只是畫面上看起來有字但其實沒存住）
  RVtrialAddNewSave();
  assertEq(slot.students[0].name, '王小美', 'Case6c: 切換狀態後存檔，姓名要正確寫入座位');
})();

// ---- Case 7：原班續報的學員填了換班/不續報，座位在畫面上顯示成空位
// （「—」+「+」），但底層seat.empty其實還是false、seat.name還留著他的
// 名字——點「+新增新生」打開視窗時，姓名框應該要空白，不能把這個要離開
// 的學員名字誤判成「正在編輯他」而整個帶出來 ----
(function(){
  var slot = makeSlot('四', '16:00', 'C', 'Amy', 2);
  slot.students[0] = {order:1, name:'王小明', special:false, upgrade:'', empty:false, _trial:'keep'};
  global.SLOTS_X = [slot];
  global.SLOTS_B = [];
  global._dedupMock = {'王小明': {plan:'change'}};
  calls = [];
  RVtrialAddNewOpen('X', 0, 0);
  assertTrue(global._trialAddNewIsNew === true, 'Case7: 原班續報但填換班的座位，點+應該當成「新增」處理，不是「編輯」');
  assertEq(global._trialAddNewDraft, {name:'', status:'new'}, 'Case7: 草稿姓名要空白，不能帶出要離開的原班續報學員姓名');
})();

// ---- Case 8：延續Case 7的情境，存檔後：(a) 新學員姓名要正確寫入座位；
// (b) 原本要離開的續報學員資料要存進seat._vacated備查（跟拖曳候補生頂替
// 時的行為一致，下面footnote才看得到「原本是誰、為什麼離開」）；
// (c) 不能把原本續報學員在SEAT_X的正式生名單紀錄名字改掉——那是他自己的
// 紀錄，應該要新增一筆全新的紀錄給新生，不是鳩占鵲巢 ----
(function(){
  var slot = makeSlot('四', '16:00', 'C', 'Amy', 2);
  slot.students[0] = {order:1, name:'王小明', special:false, upgrade:'', empty:false, _trial:'keep'};
  global.SLOTS_X = [slot];
  global.SLOTS_B = [];
  global._dedupMock = {'王小明': {plan:'change'}};
  global.SEAT_X = [{order:'1', teacher:'Amy', day:'四', time:'16:00', cls:'C', parent:'王爸爸',
    name:'王小明', dob:'2018-01-01', total_s:'10', seasons:'26S1,26S2', phone:'0912345678',
    special:false, upgrade:'', hall:'西屯'}];
  global.SEAT_B = [];
  calls = [];
  RVtrialAddNewOpen('X', 0, 0);
  document.getElementById('rv-addnew-name').value = '陳小華';
  RVtrialAddNewSave();

  var seat = slot.students[0];
  assertEq(seat.name, '陳小華', 'Case8: 座位姓名要正確寫入新生');
  assertEq(seat._trial, 'new', 'Case8: 座位要標記成_trial=new');
  assertTrue(!!seat._vacated, 'Case8: 原本要離開的續報學員資料要存進seat._vacated備查');
  assertEq(seat._vacated.name, '王小明', 'Case8: _vacated要記錄原本離開的學員姓名');
  assertEq(seat._vacated.note, '換班', 'Case8: _vacated備註要正確反映換班（不是不續報）');

  assertEq(global.SEAT_X.length, 2, 'Case8: 要新增一筆全新的SEAT_X紀錄給新生，原本王小明那筆要保留，不是改名字');
  var wangRec = global.SEAT_X.filter(function(r){ return r.name === '王小明'; })[0];
  assertTrue(!!wangRec, 'Case8: 王小明原本的SEAT_X紀錄不能被洗掉');
  assertEq(wangRec.phone, '0912345678', 'Case8: 王小明原本的聯絡資料也要完整保留，不能被蓋掉');
  var chenRec = global.SEAT_X.filter(function(r){ return r.name === '陳小華'; })[0];
  assertTrue(!!chenRec, 'Case8: 新生陳小華要有自己獨立的SEAT_X紀錄');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
