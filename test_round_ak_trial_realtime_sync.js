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

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
