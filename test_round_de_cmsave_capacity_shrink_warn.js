// Round DE：班級管理「編輯班次」把容量調小時，原本cmSave()直接
// sl.students=sl.students.slice(0,cap)，不管容量以外的座位是不是已經排了
// 真正的學員，就這樣悄悄砍掉——跟「帶入原班學員」容量不足無聲丟人是同一類
// bug的另一個入口。真實案例：Kelvin把27S1週五10:40 TC班的容量從6調成4時，
// 已經排進這班的學員會被直接砍掉2位，完全沒有警示。
//
// 修正：容量往下調且被砍掉的座位裡有非空(!empty)的真人時，先跳confirm列出
// 姓名，使用者取消就整個儲存動作中止(day/time/cls/teacher都不會被改)；容量
// 以外的座位本來就是空的（沒有真人會被砍）則維持原樣，不用額外確認。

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

function makeSlot(students){
  return {day:'五', time:'10:40', cls:'A', teacher:'TC', students:students};
}
function filledStudents(names, totalCap){
  var out = [];
  names.forEach(function(n, i){ out.push({order:i+1, name:n, empty:false, special:false}); });
  for(var i = names.length; i < totalCap; i++) out.push({order:i+1, name:'', empty:true, special:false});
  return out;
}

function setupDom(formVals){
  var elMap = {};
  var created = {};
  elMap['cm-day'] = {value: formVals.day};
  elMap['cm-time'] = {value: formVals.time};
  elMap['cm-cls'] = {value: formVals.cls};
  elMap['cm-teacher'] = {value: formVals.teacher};
  elMap['cm-cap'] = {value: String(formVals.cap)};
  elMap['cm-modal-err'] = {textContent:'', style:{display:'none'}};
  elMap['cm-edit-idx'] = {value: String(formVals.editIdx)};
  elMap['cm-modal'] = {classList:{remove:function(){}, add:function(){}}};
  elMap['formal-grid-view'] = {style:{display:'none'}};
  global.document = {
    getElementById: function(id){ return elMap[id]; }
  };
  global._cmHall = 'X';
  return elMap;
}

// ---- Part 1：容量以外的座位是真人時，要先跳confirm，取消的話整個不儲存 ----
(function(){
  var sl = makeSlot(filledStudents(['繆語芯','楊宸玥','林宇綸','張可柔','張可睿','林裕原'], 6));
  var slotsArr = [sl];
  setupDom({day:'五', time:'10:40', cls:'A', teacher:'TC', cap:4, editIdx:0});
  global.cmGetSlots = function(){ return slotsArr; };
  global.cmSetSlots = function(){ saveCalled = true; };
  global.cmRender = function(){};
  var saveCalled = false;
  var confirmMsg = null;
  global.confirm = function(msg){ confirmMsg = msg; return false; }; // 模擬使用者按「取消」

  eval(extractFn('cmSave'));
  cmSave();

  assertTrue(confirmMsg !== null, '容量以外座位有真人時，應該要跳confirm詢問');
  assertTrue(confirmMsg.indexOf('張可睿') >= 0 && confirmMsg.indexOf('林裕原') >= 0 && confirmMsg.indexOf('張可柔') < 0,
    'confirm訊息要列出容量以外會被移除的2位學員姓名(張可睿、林裕原)，容量內的張可柔不應該被列入');
  assertEq(sl.students.length, 6, '使用者取消confirm時，容量不應該被改動（還是6人）');
  assertEq(sl.students.map(function(s){return s.name;}), ['繆語芯','楊宸玥','林宇綸','張可柔','張可睿','林裕原'],
    '使用者取消confirm時，學員名單應該完全不變');
  assertTrue(saveCalled === false, '使用者取消confirm時，不應該呼叫cmSetSlots儲存');
})();

// ---- Part 2：使用者按「確定」時，才真的照原本邏輯砍到新容量 ----
(function(){
  var sl = makeSlot(filledStudents(['繆語芯','楊宸玥','林宇綸','張可柔','張可睿','林裕原'], 6));
  var slotsArr = [sl];
  setupDom({day:'五', time:'10:40', cls:'A', teacher:'TC', cap:4, editIdx:0});
  global.cmGetSlots = function(){ return slotsArr; };
  var saveCalled = false;
  global.cmSetSlots = function(){ saveCalled = true; };
  global.cmRender = function(){};
  global.confirm = function(){ return true; }; // 模擬使用者按「確定」

  eval(extractFn('cmSave'));
  cmSave();

  assertEq(sl.students.length, 4, '使用者確認後，容量應該真的縮減為4');
  assertEq(sl.students.map(function(s){return s.name;}), ['繆語芯','楊宸玥','林宇綸','張可柔'], '確認後保留前4位學員');
  assertTrue(saveCalled === true, '使用者確認後，應該正常呼叫cmSetSlots儲存');
})();

// ---- Part 3：容量以外的座位本來就是空的，不應該跳confirm（維持原有行為）----
(function(){
  var sl = makeSlot(filledStudents(['繆語芯','楊宸玥'], 6)); // 只有2個真人，其餘4個空位
  var slotsArr = [sl];
  setupDom({day:'五', time:'10:40', cls:'A', teacher:'TC', cap:4, editIdx:0});
  global.cmGetSlots = function(){ return slotsArr; };
  global.cmSetSlots = function(){};
  global.cmRender = function(){};
  var confirmCalled = false;
  global.confirm = function(){ confirmCalled = true; return true; };

  eval(extractFn('cmSave'));
  cmSave();

  assertTrue(confirmCalled === false, '容量以外的座位本來就是空的（沒有真人），不應該跳confirm');
  assertEq(sl.students.length, 4, '容量應該正常縮減為4');
})();

// ---- Part 4：容量往上調，維持原有行為不受影響（不應該跳confirm）----
(function(){
  var sl = makeSlot(filledStudents(['繆語芯','楊宸玥'], 2));
  var slotsArr = [sl];
  setupDom({day:'五', time:'10:40', cls:'A', teacher:'TC', cap:6, editIdx:0});
  global.cmGetSlots = function(){ return slotsArr; };
  global.cmSetSlots = function(){};
  global.cmRender = function(){};
  var confirmCalled = false;
  global.confirm = function(){ confirmCalled = true; return true; };

  eval(extractFn('cmSave'));
  cmSave();

  assertTrue(confirmCalled === false, '容量往上調不應該跳confirm');
  assertEq(sl.students.length, 6, '容量應該正常增加為6（新增的都是空位）');
  assertEq(sl.students[5].empty, true, '新增出來的第6個座位應該是空位');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
