// Round DD：劃位試排「帶入原班學員」(_rvTrialApplyImport / RVtrialDoImport /
// RVtrialImportAll)在來源班次(上一季)的人數比目標班次(這一季)目前的容量還多
// 時，原本會把容量以外的人直接無聲丟掉——不只是名單裡看不到，連回傳的「已
// 帶入人數」都是算來源人數、不是實際真正塞進去的人數，Kelvin完全看不出來
// 漏了誰。真實案例：張可柔/張可睿在26S3季週五10:40 TC班有6位學員，27S1季
// 這班目前容量只有4，帶入時這兩人就這樣消失，沒有任何提示。
//
// 修正：_rvTrialApplyImport()回傳實際真正複製進去的人數(copied，不是來源總
// 人數)，並且把超出容量沒帶到的姓名記在target._trialImportDropped上；
// RVtrialDoImport()的完成提示、RVtrialImportAll()的批次結果清單都要把這份
// 名單顯示出來警示Kelvin，而不是悄悄漏掉。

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

eval(extractFn('_rvTrialApplyImport'));

function makeTarget(cap){
  var students = [];
  for(var i=0;i<cap;i++) students.push({order:i+1, name:'', empty:true, special:false});
  return {day:'五', time:'10:40', cls:'A', teacher:'TC', students:students};
}
function makeSrcStudents(names){
  return names.map(function(n, i){ return {order:i+1, name:n, empty:false, special:false}; });
}

// ---- Part 1：來源人數(6) > 目標容量(4)，真實案例(張可柔/張可睿)的縮影 ----
(function(){
  var target = makeTarget(4);
  var src = {slot:{students: makeSrcStudents(['繆語芯','楊宸玥','林宇綸','張可柔','張可睿','林裕原'])}, key:'26S3|X|五|10:40|A|TC'};

  var n = _rvTrialApplyImport(target, src);

  assertEq(n, 4, '容量只有4時，回傳值應該是實際帶入的4人，不是來源的6人');
  assertEq(target.students.map(function(s){return s.name;}), ['繆語芯','楊宸玥','林宇綸','張可柔'], '容量內的前4人應該依序帶入');
  assertEq(target._trialImportDropped, ['張可睿','林裕原'], '超出容量沒帶到的後2人姓名要記在_trialImportDropped，不能悄悄消失');
})();

// ---- Part 2：來源人數 <= 目標容量，dropped應該是空陣列（不影響原有行為）----
(function(){
  var target = makeTarget(6);
  var src = {slot:{students: makeSrcStudents(['林小寶'])}, key:'26S3|X|二|10:00|E|GA'};

  var n = _rvTrialApplyImport(target, src);

  assertEq(n, 1, '容量夠用時，回傳值照舊是實際帶入人數');
  assertEq(target._trialImportDropped, [], '容量夠用時，_trialImportDropped應該是空陣列，不是undefined');
})();

// ---- Part 3：RVtrialDoImport()的完成提示要包含容量不足警示 ----
(function(){
  var calls = [];
  var elMap = {};
  function makeFakeEl(){ return { classList: { remove: function(){ calls.push('modalClose'); }, add: function(){} } }; }
  global.document = { getElementById: function(id){ if(!elMap[id]) elMap[id] = makeFakeEl(); return elMap[id]; } };
  global.alert = function(msg){ calls.push('alert:' + msg); };
  global.querySelector = undefined;
  document.querySelector = function(){ return {value: '0'}; };

  eval(extractFn('RVtrialDoImport'));

  var target = makeTarget(4);
  global.SLOTS_X = [target];
  global._trialImportTarget = {hall:'X', slotIdx:0};
  global._trialBatchState = null;
  global.window = { _trialSrcSlots: [ {slot:{students: makeSrcStudents(['繆語芯','楊宸玥','林宇綸','張可柔','張可睿','林裕原'])}, key:'26S3|X|五|10:40|A|TC'} ] };
  global.cmSaveLocal = function(){};
  global.RVtrialRender = function(){};

  RVtrialDoImport();

  var alertMsg = calls.filter(function(c){ return c.indexOf('alert:') === 0; })[0] || '';
  assertTrue(alertMsg.indexOf('⚠') >= 0, 'RVtrialDoImport()單班完成提示要包含警示符號(⚠)，不能只顯示✓已帶入4位學員就當作全部成功');
  assertTrue(alertMsg.indexOf('張可睿') >= 0 && alertMsg.indexOf('林裕原') >= 0, 'RVtrialDoImport()完成提示要列出沒帶入的學員姓名(張可睿、林裕原)');
  assertTrue(alertMsg.indexOf('容量') >= 0, 'RVtrialDoImport()完成提示要說明是容量不夠導致的');
})();

// ---- Part 4：批次結果清單(_trialRenderBatchModal)渲染要顯示容量不足警示 ----
(function(){
  var modalEl = { innerHTML: '', classList: { add: function(){}, remove: function(){} } };
  var elMap = { 'rv-trial-batch-modal': modalEl };
  global.document = {
    getElementById: function(id){ return elMap[id]; },
    createElement: function(){ return { classList: {add:function(){}} }; },
    body: { appendChild: function(){} }
  };
  eval(extractFn('_trialRenderBatchModal'));

  global._trialBatchState = {
    hall: 'X', hallZh: '西屯',
    autoApplied: [{day:'五', time:'10:40', cls:'A', teacher:'TC', count:4, dropped:['張可睿','林裕原']}],
    needsManual: [],
    manualDone: [],
    newClassConfirmed: []
  };

  _trialRenderBatchModal();

  assertTrue(modalEl.innerHTML.indexOf('容量不足') >= 0, '批次結果清單裡，有dropped名單的那班要顯示「容量不足」警示文字');
  assertTrue(modalEl.innerHTML.indexOf('張可睿') >= 0 && modalEl.innerHTML.indexOf('林裕原') >= 0, '批次結果清單裡要列出該班沒帶入的學員姓名');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
