// Round AR：劃位試排/正式班表，Kelvin要求「不同時段之間(09:30、09:40、
// 10:30....)，也用藍色粗線凸顯」——每一個時段(每一列)的上緣都要有藍色粗
// 線，不是只有先前已經做的「上午/下午/晚上」三段式分隔線(那個是另一條、
// 更粗的#ccc灰線，間隔更大)。這條線要蓋滿整列(不管那一格是正常班級、
// 候補欄、還是真的空著的格子)，不能走到某種格子就斷掉，所以每一種格子
// 樣板都要一起加上border-top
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

const vacSrc = extractFn('formalVacancyRender');
const gridSrc = extractFn('formalGridRender');
const cmSrc = extractFn('cmRender');
const trialSrc = extractFn('RVtrialRender');

// 每個函式(除了表頭 th 用的 dayBorder)資料列(td)相關的樣板，都要加上
// border-top:(DAY_SEP_W)px solid (DAY_SEP)，包含：有資料的格子、真的空著
// 的格子、最左邊的時段標籤欄。用同一組DAY_SEP/DAY_SEP_W變數（跟每天分隔線
// 同一套藍色），確保兩種分隔線視覺上一致
function countBorderTop(src) {
  const m = src.match(/border-top:'\+DAY_SEP_W\+'px solid '\+DAY_SEP/g);
  return m ? m.length : 0;
}

assert(countBorderTop(vacSrc) === 3, 'formalVacancyRender要有3處border-top(空格子/資料格子/時段標籤欄)：實際' + countBorderTop(vacSrc));
assert(countBorderTop(gridSrc) === 4, 'formalGridRender要有4處border-top(空格子/資料格子/WD時段標籤/SA時段標籤)：實際' + countBorderTop(gridSrc));
assert(countBorderTop(cmSrc) === 3, 'cmRender要有3處border-top(空格子/資料格子/時段標籤欄)：實際' + countBorderTop(cmSrc));
assert(countBorderTop(trialSrc) === 4, 'RVtrialRender要有4處border-top(空格子/資料格子/候補欄/時段標籤欄，WD+SA共用buildSection)：實際' + countBorderTop(trialSrc));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
