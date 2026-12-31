// Round CW：Kelvin對「填單狀況一覽」提出兩個版面要求，比照劃位試排：
// 1) 週六不應該斷行跑到下面，應該排在週五右邊（跟劃位試排
//    RVtrialRender一樣）
// 2) 不同天、不同時段之間也要有跟劃位試排一樣的藍色粗分隔線，不要只是
//    普通的灰色細格線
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

const gridRenderSrc = extractFn('RVformStatusGridRender');

// ---- Part 1：週六排版——靜態原始碼檢查 ----
// 外層容器不應該再有flex-wrap:wrap（那是造成週六斷行的原因）
assert(gridRenderSrc.indexOf('display:flex;gap:16px;align-items:flex-start') >= 0,
  '外層容器應該是display:flex(+gap)+align-items:flex-start，不應該再加flex-wrap:wrap');
// 註：不直接對原始碼整段文字做「不應該出現flex-wrap:wrap」的檢查——上面
// 這段程式碼自己的註解裡就會提到「原本...有flex-wrap:wrap」來說明這次改了
// 什麼，單純文字比對會把註解誤判成還留著這個樣式。改成只檢查實際渲染出來
// 的HTML(Part 4)，那裡才是真正會顯示給使用者看的內容，不會有註解干擾
// 平日/週六兩個區塊都要改成固定寬度(flex:0 0 <px>)，跟劃位試排同一套做法
assert(/var wdW=TW\+wdDays\.length\*SUBCOLS\*CW, saW=TW\+SUBCOLS\*CW;/.test(gridRenderSrc),
  '應該要像劃位試排一樣，各自算出平日區塊(wdW)、週六區塊(saW)的固定寬度');
assert(gridRenderSrc.indexOf("'<div style=\\'flex:0 0 '+wdW+'px;width:'+wdW+'px\\'>'") >= 0 ||
  gridRenderSrc.indexOf("<div style=\"flex:0 0 '+wdW+'px;width:'+wdW+'px\">") >= 0,
  '平日區塊的外層div應該要用flex:0 0 <固定寬度>px撐開，不會被壓縮換行');
assert(gridRenderSrc.indexOf("<div style=\"flex:0 0 '+saW+'px;width:'+saW+'px\">") >= 0,
  '週六區塊的外層div也應該要用flex:0 0 <固定寬度>px撐開，這樣才能排在平日區塊右邊而不是斷行');

// ---- Part 2：藍色粗分隔線——靜態原始碼檢查 ----
assert(/var DAY_SEP = '#3370C4';/.test(gridRenderSrc) && /var DAY_SEP_W = 3;/.test(gridRenderSrc),
  '應該要有跟劃位試排完全一樣的DAY_SEP(#3370C4)/DAY_SEP_W(3)分隔線顏色/寬度常數');
assert(gridRenderSrc.indexOf('function _dayOverlayInject(') >= 0,
  '應該要有_dayOverlayInject()這個輔助函式，跟劃位試排用同一套處理「格子裡堆疊學員時粗分隔線被切斷」的做法');
assert((gridRenderSrc.match(/border-top:'\+DAY_SEP_W\+'px solid '\+DAY_SEP/g) || []).length >= 3,
  '時段欄、空格子、有排課的格子都應該要有border-top的藍色粗線(至少3處)，不能只加在其中一種格子');
assert(gridRenderSrc.indexOf("di>0?';box-shadow:inset '+DAY_SEP_W+'px 0 0 0 '+DAY_SEP:''") >= 0,
  '表頭(th)要有跟劃位試排一樣的box-shadow天與天分隔線(第一天不用加，從第二天開始才要)');
assert(gridRenderSrc.indexOf('if(di>0&&si===0) cellStr=_dayOverlayInject(cellStr);') >= 0,
  '每天的第一個子欄位(資料列)要套用_dayOverlayInject()，讓分隔線在堆疊多個學員時也不會斷裂');

// ---- Part 3：_dayOverlayInject()本身的轉換邏輯要正確（跟劃位試排
// test_round_aq_day_separator_overlay.js驗證的行為一致）----
(function(){
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(extractFn('_dayOverlayInject'), sandbox);
  const DAY_SEP = '#3370C4', DAY_SEP_W = 3;
  sandbox.DAY_SEP = DAY_SEP;
  sandbox.DAY_SEP_W = DAY_SEP_W;
  var result = sandbox._dayOverlayInject('<td style="width:150px;border:1px solid #9aa0a6;padding:0">內容A內容B</td>');
  assert(result.indexOf('position:relative') >= 0, 'TD本身的style要加上position:relative');
  assert(result.indexOf('內容A內容B') >= 0, '原本TD裡的內容不應該被洗掉');
  var overlayIdx = result.indexOf('<div style="position:absolute');
  var tdCloseTagIdx = result.indexOf('>');
  assert(overlayIdx === tdCloseTagIdx + 1, '覆蓋層div要緊接在TD開頭標籤後面，是第一個子元素');
  assert(result.indexOf('background:'+DAY_SEP) >= 0, '覆蓋層顏色要用DAY_SEP');
  assert(result.indexOf('width:'+DAY_SEP_W+'px') >= 0, '覆蓋層寬度要用DAY_SEP_W');
  assert(result.indexOf('pointer-events:none') >= 0, '覆蓋層不能擋住底下原本的點擊事件(例如未確認學員要能點擊開編輯視窗)');
})();

// ---- Part 4：功能測試(VM執行完整RVformStatusGridRender)——實際渲染出
// 兩天(週二/週四，中間跳過週三，模擬真實班表常見的不連續天)+週六的課表，
// 確認：(a)週六table真的跟平日table被放進同一個不換行的flex容器, 而且
// 有正確的固定寬度；(b)第二個出現的平日(週四)資料列格子有被套用覆蓋層，
// 第一個(週二)沒有；(c)時段欄跟格子都看得到border-top的藍色粗線 ----
(function(){
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox._curSeason = '27S1';
  const els = {};
  function makeEl(extra) { return Object.assign({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, value: 'X' }, extra || {}); }
  sandbox.document = {
    getElementById: (id) => { if (!els[id]) els[id] = makeEl(); return els[id]; },
    querySelectorAll: () => ({ forEach: () => {} })
  };
  sandbox._rvPrevSeasonSlots = function (hall) {
    if (hall !== 'X') return [];
    return [
      { day: '二', time: '16:30', cls: 'C', teacher: 'JM', students: [{ name: '王小明' }] },
      { day: '四', time: '16:30', cls: 'C', teacher: 'JM', students: [{ name: '陳小美' }] },
      { day: '六', time: '09:00', cls: 'A', teacher: 'TC', students: [{ name: '林小華' }] }
    ];
  };
  sandbox._rvMatchRoster = function () { return { matchedByName: {} }; };
  sandbox._rvGetFollowups = function () { return {}; };
  sandbox._trialDedupedByName = function () { return {}; };

  vm.createContext(sandbox);
  vm.runInContext(extractFn('RVformStatusGridRender'), sandbox);
  sandbox.RVformStatusGridRender();

  const outHtml = els['rv-form-grid-body'].innerHTML;
  assert(outHtml.indexOf('display:flex;gap:16px;align-items:flex-start') >= 0 && outHtml.indexOf('flex-wrap:wrap') < 0,
    '實際渲染出來的外層容器不應該有flex-wrap:wrap，週六才不會被擠到下一行');
  // 平日(週二+週四)區塊跟週六區塊都要是固定寬度的div，彼此平行放在同一層
  const wdWrapMatch = /<div style="flex:0 0 (\d+)px;width:\1px">/.exec(outHtml);
  assert(wdWrapMatch, '應該要找到用flex:0 0 固定寬度包起來的區塊外層div，實際：' + outHtml.slice(0, 200));
  const wrapCount = (outHtml.match(/<div style="flex:0 0 \d+px;width:\d+px">/g) || []).length;
  assert(wrapCount === 2, '平日區塊跟週六區塊都要各自被一個固定寬度的div包起來，總共應該有2個，實際找到：' + wrapCount);

  // 週二是第一天(di===0)，不應該套用覆蓋層；週四是第二天(di===1)，資料列
  // 第一個子欄位應該要套用覆蓋層(position:relative + 覆蓋層div)
  const tueCellIdx = outHtml.indexOf('>JM<'); // 週二/週四格子都有JM老師，用第一次出現(週二)判斷
  assert(tueCellIdx >= 0, '應該要看得到JM老師的班級格子');
  // 直接用班級代號C找到學員姓名出現位置來定位對應格子範圍比較穩定：改成
  // 分別檢查「王小明」(週二)附近沒有覆蓋層、「陳小美」(週四)附近有覆蓋層
  const wangIdx = outHtml.indexOf('王小明');
  const chenIdx = outHtml.indexOf('陳小美');
  assert(wangIdx >= 0 && chenIdx >= 0, '應該要看得到王小明(週二)跟陳小美(週四)兩個學員');
  // 往回找離學員姓名最近的<td ...>開頭標籤，檢查這個td有沒有被套用覆蓋層
  function tdStartBefore(idx) { return outHtml.lastIndexOf('<td', idx); }
  function cellHasOverlay(tdStart) {
    const tdEnd = outHtml.indexOf('</td>', tdStart);
    const cellSlice = outHtml.slice(tdStart, tdEnd);
    return cellSlice.indexOf('<div style="position:absolute') >= 0 && cellSlice.indexOf('position:relative') >= 0;
  }
  assert(!cellHasOverlay(tdStartBefore(wangIdx)),
    '週二是第一天(di===0)，格子不應該套用覆蓋層(劃位試排同樣邏輯：第一天不需要分隔線)');
  assert(cellHasOverlay(tdStartBefore(chenIdx)),
    '週四是第二天(di===1)，格子應該要套用覆蓋層，確保分隔線不會被格子裡的學員border-bottom切斷');

  // 格子跟時段欄都要看得到border-top的藍色粗線
  assert(outHtml.indexOf("border-top:3px solid #3370C4") >= 0,
    '實際渲染出來的格子/時段欄應該要看得到border-top:3px solid #3370C4這條藍色粗線');
  // 表頭要看得到週四(第二天)的box-shadow分隔線，週二(第一天)不應該有
  const thTueIdx = outHtml.indexOf('週二');
  const thThuIdx = outHtml.indexOf('週四');
  const thTueTag = outHtml.slice(outHtml.lastIndexOf('<th', thTueIdx), thTueIdx);
  const thThuTag = outHtml.slice(outHtml.lastIndexOf('<th', thThuIdx), thThuIdx);
  assert(thTueTag.indexOf('box-shadow:inset') < 0, '第一天(週二)的表頭不應該有box-shadow分隔線');
  assert(thThuTag.indexOf('box-shadow:inset 3px 0 0 0 #3370C4') >= 0, '第二天(週四)的表頭應該要有box-shadow分隔線');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
