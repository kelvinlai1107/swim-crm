// Round AK：劃位試排「候補生拖進班級空位」跟「一鍵/單班帶入原班學員」都要
// 立刻同步寫進真正的班表(SLOTS_X/SLOTS_B)跟正式生名單(SEAT_X/SEAT_B)，
// 不再只是畫面暫存(placements)——這是Kelvin確認過的需求：候補拖曳跟手動
// 新增新生一樣，劃位試排結果都要即時反映在正式生名單。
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

var passed = 0, failed = 0;
function assertEq(actual, expected, msg){
  var a = JSON.stringify(actual), e = JSON.stringify(expected);
  if(a === e){ passed++; }
  else { failed++; console.log('FAIL: ' + msg + '\n  expected: ' + e + '\n  actual:   ' + a); }
}
function assertTrue(cond, msg){
  if(cond){ passed++; } else { failed++; console.log('FAIL: ' + msg); }
}

var calls = [];
global.alert = function(msg){ calls.push('alert:' + msg); };
global.confirm = function(){ return true; };
global.cmSaveLocal = function(){ calls.push('cmSaveLocal'); };
global.formalGridRender = function(){ calls.push('formalGridRender'); };
global.RVtrialRender = function(){ calls.push('RVtrialRender'); };
global._curSeason = '27S1';
var store = {};
global.localStorage = {
  getItem: function(k){ return (k in store) ? store[k] : null; },
  setItem: function(k, v){ store[k] = v; },
  removeItem: function(k){ delete store[k]; }
};

eval(extractFn('_trialDedupedByName'));
eval(extractFn('_trialDedupedByNameForSeat'));
eval(extractFn('_trialIsSeated'));
eval(extractFn('_trialAvailableSeats'));
eval(extractFn('_trialOccupySeat'));
eval(extractFn('_trialVacateSeat'));
eval(extractFn('RVtrialAssignCandidate'));
eval(extractFn('RVtrialUnassignCandidate'));
eval(extractFn('_trialCandidatesForSlot'));
eval(extractFn('_rvTrialApplyImport'));
eval(extractFn('RVtrialClearSlot'));
eval(extractFn('_trialDoneKey'));
eval(extractFn('RVtrialIsDone'));
eval(extractFn('RVtrialToggleDone'));

global._trialCtxMenu = null;
global._TRIAL_CLS_LETTERS=['N','A','B','C','D','E','F'];
global._TRIAL_LETTER_LABEL={A:'親子A',B:'親子B',C:'幼兒C',D:'幼兒D',E:'兒童E',F:'兒童F'};

function makeSlot(day, time, cls, teacher, seatCount){
  var students = [];
  for(var i = 0; i < seatCount; i++) students.push({order:i+1, name:'', special:false, upgrade:'', empty:true});
  return {day:day, time:time, cls:cls, teacher:teacher, students:students};
}

// ---- Case 1：候補生拖進真正空位——要立刻寫進sl.students跟SEAT_X，
// _trialIsSeated要能馬上偵測到 ----
(function(){
  var slot = makeSlot('二', '09:30', 'A', 'CP', 2);
  global.SLOTS_X = [slot]; global.SLOTS_B = [];
  global.SEAT_X = []; global.SEAT_B = [];
  global.RV_RAW = []; global.RV_CHOICES = {};
  calls = [];
  RVtrialAssignCandidate('X', '小明', 0);
  var seat = slot.students[0];
  assertTrue(seat.empty === false, 'Case1: 座位要變成非空');
  assertEq(seat.name, '小明', 'Case1: 座位姓名要寫入');
  assertEq(seat._trial, 'switchin', 'Case1: 要標記成switchin');
  assertEq(SEAT_X.length, 1, 'Case1: 要立刻同步新增一筆到SEAT_X');
  assertEq(SEAT_X[0].name, '小明', 'Case1: SEAT_X紀錄姓名要對');
  assertEq(SEAT_X[0].day, '二', 'Case1: SEAT_X紀錄星期要對');
  assertEq(SEAT_X[0].order, '1', 'Case1: SEAT_X紀錄座位序要對');
  var seated = _trialIsSeated('X', '小明');
  assertTrue(seated !== null && seated.slotIdx === 0 && seated.seatIdx === 0, 'Case1: _trialIsSeated要能偵測到剛拖進去的人');
  assertTrue(calls.indexOf('cmSaveLocal') !== -1, 'Case1: 要存檔');
})();

// ---- Case 2：此班已無空位時應該擋下來，不寫入任何資料 ----
(function(){
  var slot = makeSlot('三', '15:00', 'B', 'MA', 1);
  slot.students[0] = {order:1, name:'已經有人', special:false, upgrade:'', empty:false};
  global.SLOTS_X = [slot]; global.SLOTS_B = [];
  global.SEAT_X = []; global.SEAT_B = [];
  global.RV_RAW = []; global.RV_CHOICES = {};
  calls = [];
  RVtrialAssignCandidate('X', '小華', 0);
  assertEq(slot.students[0].name, '已經有人', 'Case2: 已滿的班不應該被改動');
  assertEq(SEAT_X.length, 0, 'Case2: 已滿的班不應該新增SEAT_X紀錄');
  assertTrue(calls.some(function(c){ return c === 'alert:此班已無空位'; }), 'Case2: 應該跳「此班已無空位」');
})();

// ---- Case 3：拖進「續報學員因換班而讓出的座位」——要把原本續報學員的
// 資料存進_vacated備查，不能整個蓋掉找不回來 ----
(function(){
  var slot = makeSlot('四', '16:20', 'C', 'Lisa', 1);
  slot.students[0] = {order:1, name:'原班小美', special:false, upgrade:'', empty:false, _trial:'keep'};
  global.SLOTS_X = [slot]; global.SLOTS_B = [];
  global.SEAT_X = []; global.SEAT_B = [];
  global.RV_RAW = [{name:'原班小美', plan:'change', submit:'2026-12-01 00:00:00'}];
  global.RV_CHOICES = {};
  calls = [];
  RVtrialAssignCandidate('X', '候補小強', 0);
  var seat = slot.students[0];
  assertEq(seat.name, '候補小強', 'Case3: 座位要變成候補生的名字');
  assertEq(seat._trial, 'switchin', 'Case3: 要標記switchin');
  assertEq(seat._vacated, {name:'原班小美', note:'換班'}, 'Case3: 原本換班讓位的學員資料要存進_vacated備查，不能找不回來');
  assertEq(SEAT_X.length, 1, 'Case3: 正式生名單要新增候補小強的紀錄');
  assertEq(SEAT_X[0].name, '候補小強', 'Case3: 正式生名單紀錄姓名要對');
})();

// ---- Case 4：把候補生從A班改拖到B班（同一人換班）——A班要還原、B班要
// 寫入，正式生名單只能有一筆，不能同時占兩班 ----
(function(){
  var slotA = makeSlot('二', '09:30', 'A', 'CP', 1);
  var slotB = makeSlot('二', '09:30', 'B', 'MA', 1);
  global.SLOTS_X = [slotA, slotB]; global.SLOTS_B = [];
  global.SEAT_X = []; global.SEAT_B = [];
  global.RV_RAW = []; global.RV_CHOICES = {};
  calls = [];
  RVtrialAssignCandidate('X', '小明', 0);
  assertEq(SEAT_X.length, 1, 'Case4: 先拖進A班，SEAT_X應該有一筆');
  RVtrialAssignCandidate('X', '小明', 1);
  assertTrue(slotA.students[0].empty === true, 'Case4: 改拖到B班後，A班原本的座位要還原成空位');
  assertEq(slotB.students[0].name, '小明', 'Case4: B班座位要寫入小明');
  assertEq(SEAT_X.length, 1, 'Case4: 正式生名單應該只有一筆（不能A班B班都留著）');
  assertEq(SEAT_X[0].cls, 'B', 'Case4: 正式生名單那一筆要更新成B班');
})();

// ---- Case 5：拖回候補名單（取消指定）——座位要還原、正式生名單紀錄要刪掉 ----
(function(){
  var slot = makeSlot('五', '17:00', 'D', 'BN', 1);
  global.SLOTS_X = [slot]; global.SLOTS_B = [];
  global.SEAT_X = []; global.SEAT_B = [];
  global.RV_RAW = []; global.RV_CHOICES = {};
  calls = [];
  RVtrialAssignCandidate('X', '小花', 0);
  assertEq(SEAT_X.length, 1, 'Case5: 先確認有拖進去');
  calls = [];
  RVtrialUnassignCandidate('X', '小花');
  assertTrue(slot.students[0].empty === true, 'Case5: 取消指定後座位要變回空位');
  assertEq(SEAT_X.length, 0, 'Case5: 取消指定後正式生名單紀錄要刪掉');
  assertTrue(calls.indexOf('cmSaveLocal') !== -1, 'Case5: 要存檔');
})();

// ---- Case 6：_trialCandidatesForSlot 要用「是否已經有真正座位」來排除，
// 不是用舊的placements暫存表 ----
(function(){
  var slot = makeSlot('二', '09:30', 'A', 'CP', 2);
  global.SLOTS_X = [slot]; global.SLOTS_B = [];
  global.SEAT_X = []; global.SEAT_B = [];
  global.RV_RAW = [
    {name:'小明', plan:'change', submit:'2026-12-01 00:00:00'},
    {name:'小華', plan:'change', submit:'2026-12-01 00:00:00'}
  ];
  global.RV_CHOICES = {};
  global.RV_WL = {
    '西屯親子A': [
      {name:'小明', home:'西屯', submit:'2026-12-01', fallback:'', slots:[{rank:1, slot:'週二 09:30'}], change_reason:'能力升級要換班', special_note:'會怕水，需要老師多留意'},
      {name:'小華', home:'西屯', submit:'2026-12-02', fallback:'', slots:[{rank:1, slot:'週二 09:30'}]}
    ]
  };
  var dedupedByName = _trialDedupedByName();
  var before = _trialCandidatesForSlot('X', '西屯', '二', '09:30', dedupedByName);
  assertEq(before.map(function(p){return p.name;}), ['小明','小華'], 'Case6: 都還沒被拖進任何班次時，兩人都應該出現在候補名單');
  assertEq(before[0].change_reason, '能力升級要換班', 'Case6: 候補卡片的換班原因要從RV_WL帶出來，之前漏帶導致彈窗看不到換班原因');
  assertEq(before[1].change_reason, undefined, 'Case6: 沒有填換班原因的人不應該憑空多出一個值');
  assertEq(before[0].special_note, '會怕水，需要老師多留意', 'Case6: 候補卡片的特殊需求也要從RV_WL帶出來，彈窗才顯示得出來');
  assertEq(before[1].special_note, undefined, 'Case6: 沒有填特殊需求的人不應該憑空多出一個值');
  RVtrialAssignCandidate('X', '小明', 0);
  var dedupedByName2 = _trialDedupedByName();
  var after = _trialCandidatesForSlot('X', '西屯', '二', '09:30', dedupedByName2);
  assertEq(after.map(function(p){return p.name;}), ['小華'], 'Case6: 小明已經被拖進班次了，候補名單裡不應該再出現');
})();

// ---- Case 7：「帶入原班學員」要同步寫進SEAT_X ----
(function(){
  var target = makeSlot('二', '09:30', 'A', 'CP', 2);
  var srcSlot = {students:[
    {name:'原班甲', empty:false, special:false},
    {name:'原班乙', empty:false, special:true}
  ]};
  var src = {hall:'X', slot:srcSlot, key:'src1'};
  global.SEAT_X = []; global.SEAT_B = [];
  calls = [];
  _rvTrialApplyImport(target, src);
  assertEq(target.students[0].name, '原班甲', 'Case7: 第一個座位要帶入原班甲');
  assertEq(SEAT_X.length, 2, 'Case7: 應該同步新增兩筆SEAT_X紀錄');
  assertEq(SEAT_X[1].special, true, 'Case7: special欄位也要帶過去');

  // ---- 補上家長資料後，重新帶入「同一個人」不應該把家長資料洗掉 ----
  SEAT_X[0].parent = '王媽媽';
  _rvTrialApplyImport(target, src);
  assertEq(SEAT_X.length, 2, 'Case7b: 重新帶入同樣的人不應該變成多筆');
  assertEq(SEAT_X[0].parent, '王媽媽', 'Case7b: 同一個人重新帶入，不應該洗掉已經手動補上的家長資料');

  // ---- 改選別的來源（換掉其中一個人）：換掉的人要整筆重填，剩下的人保留 ----
  var src2 = {hall:'X', slot:{students:[
    {name:'原班甲', empty:false, special:false},
    {name:'原班丙', empty:false, special:false}
  ]}, key:'src2'};
  _rvTrialApplyImport(target, src2);
  assertEq(SEAT_X.length, 2, 'Case7c: 改選來源後應該還是兩筆');
  assertEq(SEAT_X[0].parent, '王媽媽', 'Case7c: 沒換掉的原班甲要保留家長資料');
  assertEq(SEAT_X[1].name, '原班丙', 'Case7c: 換掉的座位姓名要更新');
  assertEq(SEAT_X[1].parent, '', 'Case7c: 換掉的座位是新的人，家長資料要是空的（不是原班乙的舊資料）');
})();

// ---- Case 8：清空班級要把正式生名單對應的紀錄一起刪掉 ----
(function(){
  var slot = makeSlot('四', '16:20', 'C', 'Lisa', 2);
  slot.students[0] = {order:1, name:'待清空甲', special:false, upgrade:'', empty:false};
  slot.students[1] = {order:2, name:'待清空乙', special:false, upgrade:'', empty:false};
  global.SLOTS_X = [slot]; global.SLOTS_B = [];
  global.SEAT_X = [
    {order:'1', teacher:'Lisa', day:'四', time:'16:20', cls:'C', name:'待清空甲', hall:'西屯'},
    {order:'2', teacher:'Lisa', day:'四', time:'16:20', cls:'C', name:'待清空乙', hall:'西屯'},
    {order:'1', teacher:'MA', day:'三', time:'15:00', cls:'B', name:'別班學員', hall:'西屯'}
  ];
  global.SEAT_B = [];
  calls = [];
  RVtrialClearSlot('X', 0);
  assertEq(slot.students[0].empty, true, 'Case8: 座位要清空');
  assertEq(SEAT_X.length, 1, 'Case8: 這班的兩筆正式生名單紀錄要被刪掉');
  assertEq(SEAT_X[0].name, '別班學員', 'Case8: 別班的正式生名單紀錄不應該被誤刪');
})();

// ---- Case 9：結束劃位試排——localStorage讀寫、兩館互不影響 ----
(function(){
  store = {};
  assertTrue(RVtrialIsDone('X') === false, 'Case9: 一開始應該是還沒結束');
  RVtrialToggleDone('X');
  assertTrue(RVtrialIsDone('X') === true, 'Case9: 按過結束後應該變成已結束');
  assertTrue(RVtrialIsDone('B') === false, 'Case9: 北屯不應該被西屯影響');
  RVtrialToggleDone('X');
  assertTrue(RVtrialIsDone('X') === false, 'Case9: 再按一次（撤銷）應該變回還沒結束');
})();

// ---- Case 10：Kelvin協調換班需求，手動把「原班續報(keep)」的學員拖到
// 別的時段——原本的座位要清空、新座位要變成橘底換班生(switchin)、要記下
// movedFrom(原本的班級/時段，彈窗要用)，而且正式生名單裡原本已經有的
// 家長/電話/生日資料要帶過去、不能被洗成空白 ----
(function(){
  var slotA = makeSlot('二', '09:30', 'C', 'CP', 1);
  slotA.students[0] = {order:1, name:'黃小明', special:false, upgrade:'', empty:false, _trial:'keep'};
  var slotB = makeSlot('三', '15:00', 'D', 'MA', 1);
  global.SLOTS_X = [slotA, slotB]; global.SLOTS_B = [];
  global.SEAT_X = [{order:'1', teacher:'CP', day:'二', time:'09:30', cls:'C', parent:'黃媽媽', name:'黃小明', dob:'2018-01-01', total_s:'12', seasons:'26S2,27S1', phone:'0912345678', special:false, upgrade:'', hall:'西屯'}];
  global.SEAT_B = [];
  global.RV_RAW = [{name:'黃小明', plan:'same', submit:'2026-12-01 00:00:00'}];
  global.RV_CHOICES = {};
  calls = [];
  RVtrialAssignCandidate('X', '黃小明', 1);
  assertEq(slotA.students[0].empty, true, 'Case10: 原本原班續報坐的座位要清空');
  assertEq(slotA.students[0]._trial, undefined, 'Case10: 原本座位的_trial標記要清掉');
  var newSeat = slotB.students[0];
  assertEq(newSeat.name, '黃小明', 'Case10: 新座位姓名要正確');
  assertEq(newSeat.empty, false, 'Case10: 新座位要變成非空');
  assertEq(newSeat._trial, 'switchin', 'Case10: 新座位要標記成換班生(橘底)');
  assertEq(newSeat._movedFrom, {day:'二', time:'09:30', cls:'C', teacher:'CP', seatIdx:0}, 'Case10: 要記下原本的班級/時段(含seatIdx，退回候補名單時才能準確復原座位)，彈窗才能顯示「原班時段」');
  assertEq(SEAT_X.length, 1, 'Case10: 正式生名單應該還是只有一筆（搬過去，不是多一筆）');
  assertEq(SEAT_X[0].day, '三', 'Case10: 正式生名單紀錄要更新成新的時段');
  assertEq(SEAT_X[0].cls, 'D', 'Case10: 正式生名單紀錄要更新成新的班級');
  assertEq(SEAT_X[0].parent, '黃媽媽', 'Case10: 家長資料不應該被洗掉，要帶到新座位去');
  assertEq(SEAT_X[0].phone, '0912345678', 'Case10: 電話資料不應該被洗掉');
  assertEq(SEAT_X[0].dob, '2018-01-01', 'Case10: 生日資料不應該被洗掉');
  assertTrue(_trialIsSeated('X', '黃小明').slotIdx === 1, 'Case10: _trialIsSeated要能偵測到搬到新班級了');
})();

// ---- Case 11：已經搬過一次的換班生，再搬第二次——movedFrom要維持第一次
// 的原班資訊，不能變成第二站（半路這一站不是真正的原班） ----
(function(){
  var slotA = makeSlot('二', '09:30', 'C', 'CP', 1);
  slotA.students[0] = {order:1, name:'林小華', special:false, upgrade:'', empty:false, _trial:'keep'};
  var slotB = makeSlot('三', '15:00', 'D', 'MA', 1);
  var slotC = makeSlot('四', '17:00', 'E', 'BN', 1);
  global.SLOTS_X = [slotA, slotB, slotC]; global.SLOTS_B = [];
  global.SEAT_X = [{order:'1', teacher:'CP', day:'二', time:'09:30', cls:'C', parent:'林爸爸', name:'林小華', dob:'', total_s:'', seasons:'', phone:'0922334455', special:false, upgrade:'', hall:'西屯'}];
  global.SEAT_B = [];
  global.RV_RAW = [{name:'林小華', plan:'same', submit:'2026-12-01 00:00:00'}];
  global.RV_CHOICES = {};
  calls = [];
  RVtrialAssignCandidate('X', '林小華', 1); // 第一次搬：slotA -> slotB
  RVtrialAssignCandidate('X', '林小華', 2); // 第二次搬：slotB -> slotC
  assertEq(slotB.students[0].empty, true, 'Case11: 第二次搬動後，第一站(slotB)要清空');
  var finalSeat = slotC.students[0];
  assertEq(finalSeat.name, '林小華', 'Case11: 最終座位姓名要正確');
  assertEq(finalSeat._movedFrom, {day:'二', time:'09:30', cls:'C', teacher:'CP', seatIdx:0}, 'Case11: movedFrom要維持第一次的原班資訊(slotA)，不能變成slotB');
  assertEq(SEAT_X.length, 1, 'Case11: 正式生名單還是只有一筆');
  assertEq(SEAT_X[0].day, '四', 'Case11: 正式生名單紀錄要更新成最終的時段');
  assertEq(SEAT_X[0].phone, '0922334455', 'Case11: 搬了兩次，電話資料還是不能被洗掉');
})();

// ---- Case 12：候補名單欄的候補卡片，點擊（不是拖曳）要能開編輯填表資料
// 視窗——用來源層級檢查，因為waitlistCell是RVtrialRender內部的closure，
// 沒辦法單獨extractFn出來跑 ----
(function(){
  var waitlistCellSrc = html.slice(html.indexOf('function waitlistCell'), html.indexOf('function waitlistCell') + 1500);
  assertTrue(waitlistCellSrc.indexOf('RVstuEditOpen') >= 0,
    'Case12: 候補卡片要能呼叫RVstuEditOpen，讓Kelvin點了可以直接編輯填表資料');
  assertTrue(waitlistCellSrc.indexOf("onclick=\"RVstuEditOpen(") >= 0,
    'Case12: 要掛在onclick（點擊），不是跟拖曳(ondragstart)搞混');
  assertTrue(waitlistCellSrc.indexOf('p.submit') >= 0,
    'Case12: 開編輯視窗要帶上填單時間(submit)，RVstuEditOpen靠name+submit兩個條件才找得到正確那一筆');
})();

// ---- Case 13(2026-12-29修的bug)：候補名單幾乎都沒有進來——候補名單裡的
// 人，幾乎都是「還續報但想換時段(plan==='change')」的既有學員，所以他們
// 本來就還坐在自己原班的keep座位上，這是天經地義的事，不代表Kelvin已經
// 幫他處理過了。_trialIsSeated如果把'keep'也算進「已經坐好了」，候補名單
// 就會把幾乎所有人都濾掉，變成空的。還沒被手動拖曳過的候補生，一定要
// 繼續出現在候補名單裡 ----
(function(){
  var slotOriginal = makeSlot('二', '09:30', 'A', 'CP', 1);
  slotOriginal.students[0] = {order:1, name:'陳小美', special:false, upgrade:'', empty:false, _trial:'keep'};
  var slotTarget = makeSlot('三', '10:40', 'C', 'MA', 2);
  global.SLOTS_X = [slotOriginal, slotTarget]; global.SLOTS_B = [];
  global.SEAT_X = [{order:'1', teacher:'CP', day:'二', time:'09:30', cls:'A', parent:'陳爸爸', name:'陳小美', dob:'', total_s:'', seasons:'', phone:'0911222333', special:false, upgrade:'', hall:'西屯'}];
  global.SEAT_B = [];
  global.RV_RAW = [{name:'陳小美', plan:'change', submit:'2026-12-01 00:00:00'}];
  global.RV_CHOICES = {};
  global.RV_WL = {
    '西屯幼兒C': [{
      name:'陳小美', home:'西屯', submit:'2026-12-01 00:00:00', fallback:null,
      cur_cls:'A', cur_slot:'週二 09:30', change_reason:'', special_note:'',
      slots:[{slot:'週三 10:40', rank:1}]
    }]
  };
  var dedupedByName = _trialDedupedByName();

  var before = _trialCandidatesForSlot('X', '西屯', '三', '10:40', dedupedByName);
  assertTrue(before.some(function(c){ return c.name === '陳小美'; }),
    'Case13: 還沒被手動拖曳過的候補生(陳小美)，還坐在自己原班keep座位上是正常的，不應該被濾掉、要繼續出現在候補名單');

  // Kelvin真的把陳小美拖進這個班之後，才應該從候補名單消失（這時她的座位
  // 會變成'switchin'，原本的keep座位會被還原成空位，_trialIsSeated要能
  // 正確偵測到）
  calls = [];
  RVtrialAssignCandidate('X', '陳小美', 1);
  assertEq(slotTarget.students[0].name, '陳小美', 'Case13: 拖曳後要真的坐進目標班級');
  assertEq(slotOriginal.students[0].empty, true, 'Case13: 拖曳後原本的keep座位要讓出來');
  var after = _trialCandidatesForSlot('X', '西屯', '三', '10:40', dedupedByName);
  assertTrue(!after.some(function(c){ return c.name === '陳小美'; }),
    'Case13: 已經被手動安排(switchin)過的候補生，才應該從候補名單消失');
})();

// ---- Case 14(2026-12-29新增)：原班續報的學員被手動拖去別的時段協調換班
// (有movedFrom)，之後又被Kelvin拖出來退回候補名單(RVtrialUnassignCandidate)
// ——原本那個座位要復原回去(填回名字、改回keep狀態)，正式生名單也要補回
// 對應那一筆紀錄，不能整個人從正式生名單消失不見 ----
(function(){
  var slotOriginal = makeSlot('五', '10:30', 'A', 'MA', 2);
  slotOriginal.students[0] = {order:1, name:'張可柔', special:false, upgrade:'', empty:false, _trial:'keep'};
  var slotTarget = makeSlot('四', '10:30', 'A', 'MA', 1);
  global.SLOTS_X = [slotOriginal, slotTarget]; global.SLOTS_B = [];
  global.SEAT_X = [{order:'1', teacher:'MA', day:'五', time:'10:30', cls:'A', parent:'張爸爸', name:'張可柔', dob:'2019-05-01', total_s:'10', seasons:'27S1', phone:'0933445566', special:false, upgrade:'', hall:'西屯'}];
  global.SEAT_B = [];
  global.RV_RAW = [{name:'張可柔', plan:'change', submit:'2026-12-29 07:01:58'}];
  global.RV_CHOICES = {};
  calls = [];
  RVtrialAssignCandidate('X', '張可柔', 1); // 候補拖進去：slotOriginal(keep) -> slotTarget(switchin)
  assertEq(slotTarget.students[0]._trial, 'switchin', 'Case14: 拖進去後目標座位要是switchin(橘底)');
  assertEq(slotOriginal.students[0].empty, true, 'Case14: 拖進去後原本座位先變成空的');

  RVtrialUnassignCandidate('X', '張可柔'); // Kelvin又把她拖出來、退回候補名單

  var origSeat = slotOriginal.students[0];
  assertEq(origSeat.empty, false, 'Case14: 退回候補名單後，原本的座位要復原(不能還是空的)');
  assertEq(origSeat.name, '張可柔', 'Case14: 復原的座位姓名要正確');
  assertEq(origSeat._trial, 'keep', 'Case14: 復原的座位要改回keep狀態，這樣格子下方才會重新顯示「張可柔（換班）」的灰字備查');
  assertEq(slotTarget.students[0].empty, true, 'Case14: 目標座位要清空');
  assertEq(SEAT_X.length, 1, 'Case14: 正式生名單要補回對應那一筆紀錄，不能整個人消失不見');
  assertEq(SEAT_X[0].day, '五', 'Case14: 正式生名單紀錄要恢復成原本的星期');
  assertEq(SEAT_X[0].time, '10:30', 'Case14: 正式生名單紀錄要恢復成原本的時段');
  assertEq(SEAT_X[0].cls, 'A', 'Case14: 正式生名單紀錄要恢復成原本的班級');
  assertEq(SEAT_X[0].parent, '張爸爸', 'Case14: 家長資料不應該被洗掉');
  assertEq(SEAT_X[0].phone, '0933445566', 'Case14: 電話資料不應該被洗掉');
  assertEq(SEAT_X[0].dob, '2019-05-01', 'Case14: 生日資料不應該被洗掉');
})();

// ---- Case 15：Case14同樣的情境，但原本那個座位在退回候補名單之前，已經
// 被別人佔走了（例如同一班另一個候補生被安排進來）——這種情況下不應該
// 覆蓋別人的座位，復原失敗就算了（這是可接受的邊界情況，不強求一定要
// 找到完全對應的座位）----
(function(){
  var slotOriginal = makeSlot('五', '10:30', 'A', 'MA', 1); // 只有1個座位
  slotOriginal.students[0] = {order:1, name:'張可柔', special:false, upgrade:'', empty:false, _trial:'keep'};
  var slotTarget = makeSlot('四', '10:30', 'A', 'MA', 1);
  global.SLOTS_X = [slotOriginal, slotTarget]; global.SLOTS_B = [];
  global.SEAT_X = [{order:'1', teacher:'MA', day:'五', time:'10:30', cls:'A', parent:'張爸爸', name:'張可柔', dob:'', total_s:'', seasons:'', phone:'', special:false, upgrade:'', hall:'西屯'}];
  global.SEAT_B = [];
  global.RV_RAW = [{name:'張可柔', plan:'change', submit:'2026-12-29 07:01:58'}];
  global.RV_CHOICES = {};
  calls = [];
  RVtrialAssignCandidate('X', '張可柔', 1);
  // 現在slotOriginal.students[0]是空的——有別的候補生用RVtrialAssignCandidate
  // 佔走它（唯一座位）
  global.RV_RAW.push({name:'林小弟', plan:'change', submit:'2026-12-01 00:00:00'});
  RVtrialAssignCandidate('X', '林小弟', 0);
  assertEq(slotOriginal.students[0].name, '林小弟', 'Case15: 前置狀態確認——原本的座位現在被林小弟佔走了');

  RVtrialUnassignCandidate('X', '張可柔'); // 張可柔退回候補名單，但原座位已經被佔走
  assertEq(slotOriginal.students[0].name, '林小弟', 'Case15: 原本座位已經被別人佔走，退回候補名單時不應該覆蓋掉別人的座位');
})();

// ---- Case 16(2026-12-29新增)：候補卡片不應該再有title屬性——原本的
// title會讓瀏覽器自己跳出一個黑底原生提示框，跟attachTrialTooltips掛的
// 自訂彈窗互搶著跳出來、擋畫面，Kelvin反映不需要再顯示這個原生提示框 ----
(function(){
  var waitlistCellSrc = html.slice(html.indexOf('function waitlistCell'), html.indexOf('function waitlistCell') + 1500);
  assertTrue(waitlistCellSrc.indexOf('title="點擊可編輯') < 0,
    'Case16: 候補卡片不應該再有title屬性，不然會多跑一個搶著跳出來的瀏覽器原生提示框');
  assertTrue(waitlistCellSrc.indexOf('RVstuEditOpen') >= 0,
    'Case16: 拿掉title之後，點擊開編輯視窗的功能(onclick="RVstuEditOpen(...)")還是要繼續正常運作');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
