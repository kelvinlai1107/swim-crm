// Round AL：劃位試排畫面拖曳候補生時，如果目標班次在目前捲動範圍之外
// （例如要往下捲動才看得到的時段），游標移到容器邊緣附近要自動幫忙捲動
// 畫面，不然根本拖不到看不見的格子裡。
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

eval(extractFn('_trialAttachAutoScroll'));

function makeBody(){
  var handlers = {};
  return {
    scrollTop: 500, scrollLeft: 500,
    getBoundingClientRect: function(){ return {top:100, bottom:700, left:50, right:950}; },
    addEventListener: function(evt, fn){ handlers[evt] = fn; },
    _fireDragover: function(clientX, clientY){ handlers['dragover']({clientX:clientX, clientY:clientY}); }
  };
}

// ---- Case 1：游標靠近容器上緣，應該往上捲（scrollTop變小）----
(function(){
  var body = makeBody();
  _trialAttachAutoScroll(body);
  var before = body.scrollTop;
  body._fireDragover(500, 110); // 距離上緣(100) 10px，小於EDGE
  assertTrue(body.scrollTop < before, 'Case1: 游標靠近上緣時 scrollTop 應該變小（往上捲）');
})();

// ---- Case 2：游標靠近容器下緣，應該往下捲（scrollTop變大）—— 對應Kelvin
// 遇到的狀況：候補生要拖到視窗下方還沒捲到的時段 ----
(function(){
  var body = makeBody();
  _trialAttachAutoScroll(body);
  var before = body.scrollTop;
  body._fireDragover(500, 690); // 距離下緣(700) 10px
  assertTrue(body.scrollTop > before, 'Case2: 游標靠近下緣時 scrollTop 應該變大（往下捲），這樣才拖得到視窗外的時段');
})();

// ---- Case 3：游標在容器正中間，不應該亂捲 ----
(function(){
  var body = makeBody();
  _trialAttachAutoScroll(body);
  var beforeTop = body.scrollTop, beforeLeft = body.scrollLeft;
  body._fireDragover(500, 400);
  assertEq(body.scrollTop, beforeTop, 'Case3: 游標在中間時不應該捲動(垂直)');
  assertEq(body.scrollLeft, beforeLeft, 'Case3: 游標在中間時不應該捲動(水平)');
})();

// ---- Case 4：左右邊緣同理（例如班次很多欄、要水平捲到後面的日期）----
(function(){
  var body = makeBody();
  _trialAttachAutoScroll(body);
  var beforeLeft = body.scrollLeft;
  body._fireDragover(940, 400); // 距離右緣(950) 10px
  assertTrue(body.scrollLeft > beforeLeft, 'Case4: 游標靠近右緣時應該往右捲，才能拖到後面星期幾的欄位');
})();

// ---- Case 5：同一個body元素重複呼叫，不應該重複掛監聽器（不然會越捲越快）----
(function(){
  var body = makeBody();
  var bindCount = 0;
  var origAdd = body.addEventListener;
  body.addEventListener = function(evt, fn){ bindCount++; origAdd.call(body, evt, fn); };
  _trialAttachAutoScroll(body);
  _trialAttachAutoScroll(body);
  _trialAttachAutoScroll(body);
  assertEq(bindCount, 1, 'Case5: 同一個容器重複呼叫，只應該掛一次監聽器，避免重複觸發、越捲越快');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
