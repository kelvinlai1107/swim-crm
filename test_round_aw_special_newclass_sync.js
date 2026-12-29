// Round AW：兩個Kelvin提出的需求：
// 1. 劃位試排裡顯示的「🆕 新開班」標記，正式生「劃位表」(formalGridRender
//    的cellHTML)裡也要看得到，不然門市老師只看劃位表會看不出這班是新開的。
// 2. 劃位試排的格子裡，不管是原班生(_trial==='keep'/'same')還是候補生/
//    換班生(_trial==='switchin')，只要是特殊生(s.special===true)都要顯示
//    「特」標籤，Kelvin排學員時要看得到，因為他不會讓一班超過兩個特殊生。
const fs = require('fs');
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

// ---- _rvSpecialBadge() 直接單元測試 ----
const sandbox = {};
const vm = require('vm');
vm.createContext(sandbox);
vm.runInContext(extractFn('_rvSpecialBadge'), sandbox);

assert(sandbox._rvSpecialBadge(true).indexOf('特') >= 0, '特殊生(special===true)應該產生含「特」字的標籤');
assert(sandbox._rvSpecialBadge(false) === '', '非特殊生(special===false)不應該產生任何標籤');
assert(sandbox._rvSpecialBadge(undefined) === '', '沒有special欄位(undefined)不應該產生任何標籤，也不能噴錯誤');

// ---- 劃位試排：buildDisplayRows要把s.special也放進row物件，slotCell的
// switchin跟原班生(plain)兩個分支都要呼叫_rvSpecialBadge(r.special) ----
const buildDisplayRowsSrc = extractFn('buildDisplayRows');
assert(buildDisplayRowsSrc.indexOf('special:s.special') >= 0,
  'buildDisplayRows()的row物件要帶上special欄位，slotCell渲染時才能判斷要不要顯示「特」標籤');

const rvTrialStart = html.indexOf('function RVtrialRender()');
const rvTrialSrc = html.slice(rvTrialStart, rvTrialStart + 15000);
const specialBadgeCallCount = (rvTrialSrc.match(/_rvSpecialBadge\(r\.special\)/g) || []).length;
assert(specialBadgeCallCount === 2,
  'RVtrialRender()裡應該有兩處呼叫_rvSpecialBadge(r.special)——原班生(keep/same)跟換班生(switchin)兩個分支都要顯示特殊生標籤，實際找到' + specialBadgeCallCount + '處');

// ---- 正式生「劃位表」(formalGridRender的cellHTML)：新增「🆕 新開班」
// 標記，跟劃位試排用同一個條件(sl._trialNewClass)、同一段文字 ----
const cellHTMLSrc = extractFn('cellHTML');
assert(cellHTMLSrc.indexOf('sl._trialNewClass') >= 0,
  'formalGridRender的cellHTML()要判斷sl._trialNewClass，顯示「新開班」標記');
assert(cellHTMLSrc.indexOf('🆕 新開班') >= 0,
  'cellHTML()裡要有「🆕 新開班」文字，跟劃位試排顯示的標記文字一致');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
