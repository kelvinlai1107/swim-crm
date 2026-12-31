// Round T: 劃位試排「一鍵帶入原班學員」完成單班手動確認後，跳回批次結果清單
// 繼續下一班，不用每次都跳回最外面重新點一次「一鍵帶入原班學員」。
//
// 驗證：
//  1. 從批次清單「選擇原班」進去、完成帶入後，_trialBatchState 正確把該班從
//     needsManual 移到 manualDone，並且重畫批次清單（不是跳出單班完成的 alert）。
//  2. 不是從批次清單進來的單班帶入（右鍵直接帶入），行為跟原本一樣：關掉單班
//     視窗、跳出 alert，不去動 _trialBatchState。
//  3. 取消單班挑選視窗（RVtrialCloseSinglePick）：有批次狀態就跳回批次清單，
//     沒有就單純關閉。
//  4. 關閉整個批次視窗（RVtrialCloseBatchModal）會清空 _trialBatchState。
//  5. 從批次清單點「選擇原班」(RVtrialPickFromBatch) 不會清空 _trialBatchState，
//     只有右鍵選單那個入口（RVtrialCtx 產生的 onclick）才會清空。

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

// ---- 建立一個最小可跑的測試環境 ----
var _trialBatchState = null;
var _trialImportTarget = null;
var calls = []; // 記錄被呼叫的函式，確認分支走對

function makeFakeEl(){
  var classes = {open:true};
  return { classList: { remove: function(c){ classes[c] = false; calls.push('remove-open:' + (this===undefined?'?':'')); }, add: function(c){ classes[c] = true; } }, _classes: classes };
}

var elMap = {};
global.document = {
  getElementById: function(id){
    if(!elMap[id]) elMap[id] = makeFakeEl();
    return elMap[id];
  },
  querySelector: function(){ return global._fakeRadio; }
};
global.alert = function(msg){ calls.push('alert:' + msg); };
global.window = {};

eval(extractFn('_rvTrialApplyImport'));
eval(extractFn('RVtrialDoImport'));
eval(extractFn('RVtrialCloseSinglePick'));

// 重新實作 cmSaveLocal / RVtrialRender 為 no-op（跟先前 round 的作法一致）
cmSaveLocal = function(){ calls.push('cmSaveLocal'); };
RVtrialRender = function(){ calls.push('RVtrialRender'); };
_trialRenderBatchModal = function(){ calls.push('_trialRenderBatchModal'); };

function makeTarget(day, time, cls, teacher, seatCount){
  var students = [];
  for(var i = 0; i < seatCount; i++) students.push({name:'', empty:true});
  return {day:day, time:time, cls:cls, teacher:teacher, students:students};
}

var SLOTS_X, SLOTS_B;

// ---- Case 1：從批次清單「選擇原班」進來，完成後應該跳回批次清單 ----
(function(){
  var target = makeTarget('二', '16:20', 'E', 'GA', 2);
  SLOTS_X = [target];
  SLOTS_B = [];
  _trialImportTarget = {hall:'X', slotIdx:0};
  global._fakeRadio = {value:'0'};
  global.window._trialSrcSlots = [{
    slot:{students:[{name:'王小明', empty:false, special:false},{name:'陳小華', empty:false, special:false}]},
    key:'26S3|X|二|16:20|E|GA'
  }];
  _trialBatchState = {
    hall:'X', hallZh:'西屯', autoApplied:[],
    needsManual:[{idx:0, day:'二', time:'16:20', cls:'E', teacher:'GA'}, {idx:1, day:'三', time:'10:00', cls:'A', teacher:'MA'}],
    manualDone:[]
  };
  calls = [];

  RVtrialDoImport();

  assertEq(target.students.map(function(s){return s.name;}), ['王小明','陳小華'], 'Case1: 學員正確帶入目標班次');
  assertEq(_trialBatchState.needsManual.map(function(c){return c.idx;}), [1], 'Case1: 已完成的班次從 needsManual 移除，剩下沒做的那班還在');
  assertEq(_trialBatchState.manualDone.length, 1, 'Case1: manualDone 多了一筆');
  assertEq(_trialBatchState.manualDone[0], {day:'二',time:'16:20',cls:'E',teacher:'GA',count:2,dropped:[]}, 'Case1: manualDone 記錄正確的班次與人數（容量足夠時dropped是空陣列）');
  assertTrue(calls.indexOf('_trialRenderBatchModal') !== -1, 'Case1: 有重畫批次清單');
  assertTrue(calls.indexOf('alert:✓ 已帶入 2 位學員到 週二 16:20 E班') === -1, 'Case1: 不應該跳出單班完成的 alert（因為是批次流程中）');
})();

// ---- Case 2：不是從批次清單進來的單班帶入（_trialBatchState 是 null）----
(function(){
  var target = makeTarget('四', '09:00', 'C', 'MA', 1);
  SLOTS_X = [target];
  SLOTS_B = [];
  _trialImportTarget = {hall:'X', slotIdx:0};
  global._fakeRadio = {value:'0'};
  global.window._trialSrcSlots = [{
    slot:{students:[{name:'李小龍', empty:false, special:false}]},
    key:'26S3|X|四|09:00|C|MA'
  }];
  _trialBatchState = null;
  calls = [];

  RVtrialDoImport();

  assertEq(target.students.map(function(s){return s.name;}), ['李小龍'], 'Case2: 學員正確帶入目標班次');
  assertTrue(calls.indexOf('alert:✓ 已帶入 1 位學員到 週四 09:00 C班') !== -1, 'Case2: 沒有批次狀態時，照原本行為跳出單班完成 alert');
})();

// ---- Case 3：_trialBatchState 不是這個館別時（理論上不會發生，但保守測一下）----
(function(){
  var target = makeTarget('五', '18:00', 'F', 'BN', 1);
  SLOTS_B = [target];
  SLOTS_X = [];
  _trialImportTarget = {hall:'B', slotIdx:0};
  global._fakeRadio = {value:'0'};
  global.window._trialSrcSlots = [{
    slot:{students:[{name:'周小瑜', empty:false, special:false}]},
    key:'26S3|B|五|18:00|F|BN'
  }];
  _trialBatchState = {hall:'X', hallZh:'西屯', autoApplied:[], needsManual:[], manualDone:[]};
  calls = [];

  RVtrialDoImport();

  assertTrue(calls.indexOf('alert:✓ 已帶入 1 位學員到 週五 18:00 F班') !== -1, 'Case3: 批次狀態館別不符時，當成一般單班流程，跳出 alert');
  assertEq(_trialBatchState.manualDone.length, 0, 'Case3: 不應該誤寫進另一個館別的批次狀態');
})();

// ---- Case 4：RVtrialCloseSinglePick 取消流程 ----
(function(){
  _trialBatchState = {hall:'X', hallZh:'西屯', autoApplied:[], needsManual:[], manualDone:[]};
  calls = [];
  RVtrialCloseSinglePick();
  assertTrue(calls.indexOf('_trialRenderBatchModal') !== -1, 'Case4a: 有批次狀態時取消，會跳回批次清單');

  _trialBatchState = null;
  calls = [];
  RVtrialCloseSinglePick();
  assertTrue(calls.indexOf('_trialRenderBatchModal') === -1, 'Case4b: 沒有批次狀態時取消，單純關閉不會跳批次清單');
})();

// ---- Case 5：右鍵選單進入單班帶入，onclick 字串要清空 _trialBatchState；
//              批次清單的「選擇原班」不能清空 ----
(function(){
  var ctxFn = extractFn('RVtrialCtx');
  assertTrue(ctxFn.indexOf("_trialBatchState=null;RVtrialImport(") !== -1, 'Case5a: 右鍵選單「帶入原班學員」要先清空 _trialBatchState');

  var batchRenderFn = extractFn('_trialRenderBatchModal');
  assertTrue(batchRenderFn.indexOf('RVtrialPickFromBatch(') !== -1, 'Case5b: 批次清單的按鈕要呼叫 RVtrialPickFromBatch，不是直接關窗+RVtrialImport');
  assertTrue(batchRenderFn.indexOf("_trialBatchState=null;RVtrialImport(") === -1, 'Case5c: 批次清單「選擇原班」不能清空 _trialBatchState');

  var pickFn = extractFn('RVtrialPickFromBatch');
  assertTrue(pickFn.indexOf('_trialBatchState') === -1, 'Case5d: RVtrialPickFromBatch 本身不應該去動 _trialBatchState');

  var closeBatchFn = extractFn('RVtrialCloseBatchModal');
  assertTrue(closeBatchFn.indexOf('_trialBatchState=null') !== -1, 'Case5e: 關閉整個批次視窗要清空 _trialBatchState');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
