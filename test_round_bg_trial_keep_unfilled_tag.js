// Round BG：劃位試排顯示在原班位置(_trial==='keep')的學員，有可能是真的
// 確認「原班續報」，也有可能根本還沒填表（一鍵帶入原班學員只要不是填了
// 換班/不續報，未填表的人也會被當成預設續報帶進來），畫面看起來一模一樣。
// Kelvin反映分不出來，要求完全查無填表紀錄的人在姓名後面加註「（未填）」
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

function extractLine(varName) {
  const re = new RegExp('var ' + varName + ' = [^\\n]*;');
  const m = re.exec(html);
  if (!m) throw new Error('line not found: var ' + varName);
  return m[0];
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

// 直接用extractLine抓出_keepUnfilledTag這一行邏輯本身來測試，不用整個
// 把slotCell（巢狀在RVtrialRender閉包深處、依賴一大堆外部狀態）抽出來
var tagLine = extractLine('_keepUnfilledTag');
assert(tagLine.indexOf("r.trial==='keep'") >= 0 && tagLine.indexOf('dedupedByName[r.name]') >= 0,
  '_keepUnfilledTag應該依據r.trial是否為keep、且dedupedByName查不到這個人來判斷：' + tagLine);
assert(tagLine.indexOf('（未填）') >= 0, '_keepUnfilledTag應該輸出「（未填）」這個註記文字：' + tagLine);

var fn = new Function('r', 'dedupedByName', tagLine + '\nreturn _keepUnfilledTag;');

// ---- 情境1：原班位置(_trial==='keep')，查無任何填表紀錄 → 要加註（未填） ----
var tagNoFill = fn({ trial:'keep', name:'王小明' }, {});
assert(tagNoFill.indexOf('（未填）') >= 0, '完全查無填表紀錄的原班學員，應該要加註（未填）：' + JSON.stringify(tagNoFill));

// ---- 情境2：原班位置(_trial==='keep')，但查得到填表紀錄（不管plan是什麼，
// 只要有填就不是未填）→ 不應該加註 ----
var tagFilledSame = fn({ trial:'keep', name:'陳小美' }, { '陳小美': { plan:'same' } });
assert(tagFilledSame === '', '已經確認「原班續報」的學員不應該加註（未填）：' + JSON.stringify(tagFilledSame));

// ---- 情境3：不是原班位置(_trial!=='keep'，例如候補換班進來的switchin或
// 新生new)，即使查無填表紀錄也不應該加註——這個註記只針對「原班位置看起來
// 像續報、其實可能根本沒填表」這個情境，候補換班生本來就一定查得到填表
// 紀錄(他們是從候補名單拖進來的)，新生更是跟「有沒有填續報問卷」無關 ----
var tagSwitchin = fn({ trial:'switchin', name:'林大明' }, {});
assert(tagSwitchin === '', '非原班位置(switchin)的學員不應該加註（未填）：' + JSON.stringify(tagSwitchin));
var tagNew = fn({ trial:'new', name:'新生A' }, {});
assert(tagNew === '', '新生(new)不應該加註（未填）：' + JSON.stringify(tagNew));

// ---- regression guard：slotCell渲染那一行要真的有把_keepUnfilledTag接進
// 姓名後面輸出，不能只是算出來卻沒用到 ----
assert(html.indexOf("r.name+_keepUnfilledTag+_rvSpecialBadge(r.special)") >= 0,
  'slotCell渲染原班學員姓名時，應該要把_keepUnfilledTag接在姓名後面一起輸出');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
