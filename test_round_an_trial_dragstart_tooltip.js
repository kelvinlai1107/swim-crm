// Round AN：拖曳候補卡片時，滑鼠移上去還開著的彈窗（候補卡片本身的彈窗、
// 或換班/不續報腳註的彈窗）會擋住畫面，蓋住原本要拖過去的目標格子（Kelvin
// 實際遇到：拖曳劉恒均到週六16:00時段，她自己的彈窗卻一直開著擋住目標格）。
// RVtrialDragStart() 開始拖曳時應該主動把這兩個彈窗都關掉。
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
  if(actual === expected){ passed++; }
  else { failed++; console.log('FAIL: ' + msg + '\n  expected: ' + expected + '\n  actual:   ' + actual); }
}
function assertTrue(cond, msg){
  if(cond){ passed++; } else { failed++; console.log('FAIL: ' + msg); }
}

global.window = global;
var els = {
  'rv-trial-tip': { style: { display: 'block' } },
  'rv-trial-fn-tip': { style: { display: 'block' } }
};
global.document = { getElementById: function(id){ return els[id]; } };

eval(extractFn('RVtrialDragStart'));

// ---- Case 1：開始拖曳候補卡片，候補卡片彈窗(rv-trial-tip)要關掉 ----
var fakeEv = { dataTransfer: { effectAllowed: '', setData: function(){} } };
RVtrialDragStart(fakeEv, '劉恒均');
assertEq(els['rv-trial-tip'].style.display, 'none', 'Case1: 開始拖曳後，候補卡片的彈窗應該被關掉，不然會擋住要拖過去的目標格子');
assertEq(els['rv-trial-fn-tip'].style.display, 'none', 'Case1: 換班/不續報腳註的彈窗也應該一併關掉');
assertEq(global._trialDragName, '劉恒均', 'Case1: 拖曳中的候補姓名要正確記錄下來，不影響原本的拖曳邏輯');

// ---- Case 2：彈窗元素還沒被建立過（還沒hover過任何人）時不應該報錯 ----
var elsEmpty = {};
global.document = { getElementById: function(id){ return elsEmpty[id]; } };
var fakeEv2 = { dataTransfer: { effectAllowed: '', setData: function(){} } };
try {
  RVtrialDragStart(fakeEv2, '張小明');
  passed++;
} catch(e) {
  failed++; console.log('FAIL: Case2: 彈窗元素不存在時不應該噴錯誤：' + e.message);
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
