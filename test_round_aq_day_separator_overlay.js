// Round AQ：劃位試排/正式班表(formalGridRender)的「每天之間分隔線」，
// Kelvin回報「遇到有學員就斷掉了」——格子裡堆疊多個學員時，每個學員自己
// 的border-bottom(橫跨整個格子寬度)會蓋過box-shadow疊加的那3px分隔線，
// 切出一截一截的白色缺口，看起來像斷掉的虛線。改成在td最前面塞一個絕對
// 定位的覆蓋層div(_dayOverlayInject)，定位元素固定蓋在所有內容最上層，
// 不管格子裡堆疊幾個學員都不會被蓋出缺口
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

function extractFn(name) {
  const start = html.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  let i = html.indexOf('{', start) + 1;
  let depth = 1;
  while (depth > 0 && i < html.length) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}') depth--;
    i++;
  }
  return html.slice(start, i);
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

// ---- (1) 直接驗證 _dayOverlayInject() 的轉換邏輯本身 ----
const fnSrc = extractFn('_dayOverlayInject');
const DAY_SEP = '#3370C4', DAY_SEP_W = 3;
const _dayOverlayInject = eval('(' + fnSrc.replace('function _dayOverlayInject', 'function') + ')');

const result = _dayOverlayInject('<td style="border:1px solid #9aa0a6;padding:0">內容A內容B</td>');
assert(result.indexOf('position:relative') >= 0, 'TD本身的style要加上position:relative，這樣裡面絕對定位的覆蓋層才會定位在這個TD範圍內');
assert(/^<td style="[^"]*">/.test(result), '不應該破壞原本TD的style屬性結構');
assert(result.indexOf('內容A內容B') >= 0, '原本TD裡面的內容不應該被洗掉');
const overlayIdx = result.indexOf('<div style="position:absolute');
const tdCloseTagIdx = result.indexOf('>');
assert(overlayIdx === tdCloseTagIdx + 1, '覆蓋層div要緊接在TD開頭標籤後面，是TD的第一個子元素，而不是被塞在其他內容之後');
assert(result.indexOf('background:'+DAY_SEP) >= 0, '覆蓋層的顏色要用分隔線顏色(DAY_SEP)');
assert(result.indexOf('width:'+DAY_SEP_W+'px') >= 0, '覆蓋層的寬度要用分隔線寬度(DAY_SEP_W)');
assert(result.indexOf('pointer-events:none') >= 0, '覆蓋層不能擋住底下學員格子原本的點擊/拖曳/滑鼠事件');
assert(result.lastIndexOf('</td>') === result.length - 5, '覆蓋層div要是獨立的空div，不能吃掉原本的</td>收尾');

// RVtrialRender(劃位試排)的格子，style屬性不是緊接在<td後面，前面還有
// ondragover/ondrop等屬性——這是曾經真的壞過的case：錨定在開頭的regex配
// 不到這種格子的style屬性，position:relative永遠加不上去，疊加層就會跑
// 去定位到別的祖先元素，而不是這個格子本身
var result2 = _dayOverlayInject('<td ondragover="RVtrialAllowDrop(event)" ondrop="RVtrialDropClass(event,\'X\',5)" style="width:80px;border:1px solid #9aa0a6;padding:0">內容</td>');
assert(result2.indexOf('position:relative') >= 0,
  'style屬性前面還有其他屬性(ondragover/ondrop)時，也要能正確加上position:relative');
assert(/style="[^"]*position:relative"/.test(result2),
  'position:relative要加在正確的style屬性值裡面，不能加錯地方或產生破損的HTML屬性');
var overlayIdx2 = result2.indexOf('<div style="position:absolute');
var tdCloseTagIdx2 = result2.indexOf('>');
assert(overlayIdx2 === tdCloseTagIdx2 + 1,
  '即使style前面還有其他屬性，覆蓋層div還是要緊接在整個開頭標籤(含所有屬性)後面，是第一個子元素');
assert(result2.indexOf('內容') >= 0, '原本TD裡面的內容不應該被洗掉');

// ---- (2) formalGridRender/RVtrialRender的資料列(td)格子，要改成呼叫
// _dayOverlayInject，不能再用box-shadow（那是造成斷裂的舊作法）----
const gridSrc = extractFn('formalGridRender');
const trialSrc = extractFn('RVtrialRender');
assert(gridSrc.indexOf('cellStr=_dayOverlayInject(cellStr)') >= 0,
  'formalGridRender的資料列格子要改用_dayOverlayInject，不能再用box-shadow');
assert(trialSrc.indexOf('cellStr=_dayOverlayInject(cellStr)') >= 0,
  'RVtrialRender(劃位試排)的資料列格子要改用_dayOverlayInject，不能再用box-shadow');
assert(gridSrc.indexOf("cellStr.replace(/^(<td style=\\\"[^\\\"]*)\\\"/, '$1;box-shadow:inset") < 0,
  'formalGridRender不應該再殘留舊的box-shadow資料列注入寫法');
assert(trialSrc.indexOf("cellStr.replace(/^(<td style=\\\"[^\\\"]*)\\\"/, '$1;box-shadow:inset") < 0,
  'RVtrialRender不應該再殘留舊的box-shadow資料列注入寫法');

// 表頭(th)格子內容簡單、不會有格子內堆疊學員造成的蓋線問題，維持原本的
// box-shadow寫法即可，不需要跟著改
assert(gridSrc.indexOf("box-shadow:inset '+DAY_SEP_W+'px 0 0 0 '+DAY_SEP") >= 0,
  'formalGridRender的表頭分隔線應該維持box-shadow寫法');
assert(trialSrc.indexOf("box-shadow:inset '+DAY_SEP_W+'px 0 0 0 '+DAY_SEP") >= 0,
  'RVtrialRender的表頭分隔線應該維持box-shadow寫法');

// ---- (3) formalVacancyRender/cmRender是單一div的簡單格子，不會有這個
// 蓋線問題，維持box-shadow寫法即可，不應該被誤改 ----
const vacSrc = extractFn('formalVacancyRender');
const cmSrc = extractFn('cmRender');
assert(vacSrc.indexOf('_dayOverlayInject') < 0, 'formalVacancyRender是單一div簡單格子，不需要改用覆蓋層div');
assert(cmSrc.indexOf('_dayOverlayInject') < 0, 'cmRender是單一div簡單格子，不需要改用覆蓋層div');
assert(vacSrc.indexOf("box-shadow:inset '+DAY_SEP_W+'px 0 0 0 '+DAY_SEP") >= 0,
  'formalVacancyRender應該維持原本的box-shadow寫法');
assert(cmSrc.indexOf("box-shadow:inset '+DAY_SEP_W+'px 0 0 0 '+DAY_SEP") >= 0,
  'cmRender應該維持原本的box-shadow寫法');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
