// Round CV：Kelvin要求「讓劃位試排每個學員姓名點擊後都可以連動到編輯填表
// 資料，包含原班的正式生」。
//
// 劃位試排班表格子(slotCell)裡，候補拖進來的換班生(_trial==='switchin')
// 本來就已經有點擊開「編輯填表資料」的功能(跟dedupedByName比對，查得到
// 填表紀錄才加onclick)；原班續報的學員(_trial==='keep'/'same'，正式生名單
// 繼續原班的那些)完全沒有這個功能，要點名字編輯只能切去續報表單填寫分頁
// 一個個找，很不方便。
//
// 這份測試驗證新增的_keepResolved/_keepClickAttr/cursorStyle這三行邏輯：
// 1) 原班位置、查得到填表紀錄時，要加上onclick="RVstuEditOpen(姓名,填單時間)"
// 2) 原班位置、查無填表紀錄（姓名後面標「（未填）」的那些）時，維持不可
//    點擊——沒有填表資料可以編輯
// 3) 原班位置(_trial==='keep')本來就可以拖曳，點擊功能要跟拖曳共存，滑鼠
//    游標維持原本的grab樣式，不要被點擊樣式蓋掉
// 4) 不是keep、但也查得到填表紀錄的其他「原班續報」狀態(_trial==='same'，
//    不能拖曳)，點擊功能一樣要生效，而且因為不能拖曳，滑鼠游標要顯示
//    pointer讓使用者知道可以點
// 5) 姓名裡有單引號時，onclick屬性裡要正確跳脫，不能把HTML屬性截斷
// 6) regression guard：slotCell實際渲染學員姓名的那一行，要真的把
//    _keepClickAttr接進<div>的屬性裡，不能只是算出來卻沒用到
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

// 直接抽出這三行邏輯本身來測試，不用整個把slotCell（巢狀在RVtrialRender
// 閉包深處、依賴一大堆外部狀態）抽出來——跟test_round_bg_trial_keep_
// unfilled_tag.js驗證_keepUnfilledTag用的是同一套手法
var resolvedLine = extractLine('_keepResolved');
var clickAttrLine = extractLine('_keepClickAttr');
var cursorLine = extractLine('cursorStyle');

assert(resolvedLine.indexOf('dedupedByName[r.name]') >= 0,
  '_keepResolved應該是去dedupedByName(學員志願總覽的填表結果)裡查這個人查不查得到：' + resolvedLine);
assert(clickAttrLine.indexOf('RVstuEditOpen(') >= 0,
  '_keepClickAttr應該是組出呼叫RVstuEditOpen()的onclick屬性：' + clickAttrLine);
assert(cursorLine.indexOf("r.trial==='keep'") >= 0 && cursorLine.indexOf('_keepResolved') >= 0,
  'cursorStyle應該同時考慮r.trial是不是keep(可拖曳)，以及_keepResolved(可不可以點擊)：' + cursorLine);

var fn = new Function('r', 'dedupedByName',
  resolvedLine + '\n' + clickAttrLine + '\n' + cursorLine +
  '\nreturn { clickAttr:_keepClickAttr, cursorStyle:cursorStyle, resolved:_keepResolved };');

// ---- 情境1：原班位置(keep)、查得到填表紀錄 → 要能點擊開編輯填表資料，
// 游標維持原本可拖曳的grab樣式 ----
var r1 = fn({ trial:'keep', name:'王小明' }, { '王小明': { plan:'same', submit:'2026-12-01 10:00' } });
assert(r1.clickAttr.indexOf("onclick=\"RVstuEditOpen('王小明','2026-12-01 10:00')\"") >= 0,
  '原班續報且查得到填表紀錄的學員，點擊應該要能開啟編輯填表資料視窗，實際：' + r1.clickAttr);
assert(r1.cursorStyle === ';cursor:grab',
  '原班位置(keep)本來就可以拖曳，加了點擊功能後游標還是應該顯示grab(可拖曳優先)，實際：' + r1.cursorStyle);

// ---- 情境2：原班位置(keep)、查無填表紀錄(姓名後面標「（未填）」的情況)
// → 沒有填表資料可以編輯，維持不可點擊 ----
var r2 = fn({ trial:'keep', name:'林小華' }, {});
assert(r2.clickAttr === '',
  '原班位置但完全查無填表紀錄(未填)的學員，不應該加上點擊功能(沒有填表資料可以編輯)：' + JSON.stringify(r2.clickAttr));
assert(r2.cursorStyle === ';cursor:grab',
  '即使沒有點擊功能，原班位置(keep)拖曳功能不應該受影響，游標還是要顯示grab');

// ---- 情境3：不是keep、但也是原班續報狀態(same)，查得到填表紀錄——這種
// 狀態不能拖曳，點擊功能要生效，游標要顯示pointer（不是grab，因為不能
// 拖曳；也不是空白，因為可以點擊） ----
var r3 = fn({ trial:'same', name:'陳小美' }, { '陳小美': { plan:'same', submit:'2026-12-02 09:00' } });
assert(r3.clickAttr.indexOf("onclick=\"RVstuEditOpen('陳小美','2026-12-02 09:00')\"") >= 0,
  '_trial==="same"且查得到填表紀錄時，一樣要能點擊開啟編輯填表資料視窗，實際：' + r3.clickAttr);
assert(r3.cursorStyle === ';cursor:pointer',
  '_trial==="same"不能拖曳，但查得到填表紀錄可以點擊時，游標應該顯示pointer提示使用者可以點，實際：' + r3.cursorStyle);

// ---- 情境4：不是keep、查無填表紀錄 → 維持原樣，完全不可點擊、也沒有
// 任何游標提示(跟改動前的行為一致) ----
var r4 = fn({ trial:'same', name:'查無人' }, {});
assert(r4.clickAttr === '', '查無填表紀錄時不應該有點擊功能，實際：' + JSON.stringify(r4.clickAttr));
assert(r4.cursorStyle === '', '不是keep、也查無填表紀錄時，游標樣式應該維持原本的空字串(不特別提示)，實際：' + JSON.stringify(r4.cursorStyle));

// ---- 情境5：姓名裡有單引號時，onclick屬性裡要正確跳脫，不能把HTML屬性
// 截斷（跟switchin分支/其他地方同一套跳脫方式） ----
var r5 = fn({ trial:'keep', name:"小明's" }, { "小明's": { plan:'same', submit:'2026-12-03 11:00' } });
assert(r5.clickAttr.indexOf("\\'") >= 0 && r5.clickAttr.indexOf("RVstuEditOpen('小明\\'s'") >= 0,
  '姓名裡的單引號應該要正確跳脫成\\\'，不能把onclick屬性截斷，實際：' + r5.clickAttr);

// ---- regression guard：slotCell渲染學員姓名的那一行，要真的把
// _keepClickAttr接進<div>的屬性字串裡，不能只是算出來卻沒接上去 ----
assert(html.indexOf("+_keepClickAttr+' style=\"height:'+SH+'px;border-bottom:1px solid #f0f0f0;padding:1px 5px;font-size:11px;'+nameColor+cursorStyle") >= 0,
  'slotCell渲染原班學員姓名的<div>，應該要把_keepClickAttr實際接進屬性字串裡輸出，不是算出來卻沒用到');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
