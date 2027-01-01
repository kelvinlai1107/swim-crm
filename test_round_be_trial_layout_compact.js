// Round BE：劃位試排版面壓縮
// Kelvin反映劃位試排頁面版面太高、超過一個畫面，導致候補生往下拖曳到
// 超出可視範圍的格子時會卡住（_trialAttachAutoScroll只偵測rv-trial-body
// 這個容器本身的邊界來自動捲動，如果這個容器的下邊界被版面上方太高的
// header擠出可視範圍之外，游標永遠碰不到觸發自動捲動的邊緣）。
// 1) 把「結束劃位試排」按鈕搬到跟西屯/北屯切館按鈕同一排，不再獨立佔一
//    整行（劃位試排尚未結束的最常見狀態下）
// 2) 底色說明從整排展開改成一個小標籤，滑鼠移上去才用浮動彈窗顯示完整
//    說明，平常不佔版面寬度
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

// ---- 靜態HTML結構：結束劃位試排(rv-trial-donebar)要搬進跟切館按鈕同一個
// .tb行內，不再是獨立一行、也不再有自己的margin-bottom ----
var trialBlockMatch = /<div id="rv-trial" style="display:none">[\s\S]*?<div id="rv-trial-body"/.exec(html);
assert(trialBlockMatch, '應該找得到劃位試排區塊的靜態HTML');
var trialBlock = trialBlockMatch ? trialBlockMatch[0] : '';
assert(trialBlock.indexOf('<div id="rv-trial-donebar"></div>') >= 0,
  'rv-trial-donebar應該搬進.tb這個flex行內、且不再帶自己的margin-bottom樣式');
assert(/<div id="rv-trial-legend"[^>]*><\/div>\s*<div id="rv-trial-donebar">/.test(trialBlock),
  'rv-trial-donebar在HTML結構上應該緊接在rv-trial-legend後面、都在同一個.tb容器裡');

// ---- rv-trial-body的max-height應該跟著header變矮而調整，不能維持舊的
// calc(100vh - 220px)（header變矮後舊值會讓格子底下多出一塊沒必要的空白，
// 違背「不要超過一頁」的用意） ----
var trialWithBodyMatch = /<div id="rv-trial" style="display:none">[\s\S]*?<div id="rv-trial-body"[^>]*><\/div>/.exec(html);
var trialWithBody = trialWithBodyMatch ? trialWithBodyMatch[0] : '';
assert(trialWithBody.indexOf('max-height:calc(100vh - 180px)') >= 0,
  'rv-trial-body的max-height應該收斂成calc(100vh - 180px)，反映header變矮');
assert(trialWithBody.indexOf('max-height:calc(100vh - 220px)') < 0,
  'rv-trial-body不應該維持舊版偏高的calc(100vh - 220px)');

// ---- RVtrialRender()：劃位試排尚未結束時，「結束劃位試排」按鈕本身不應該
// 再包一層獨立佔滿一行的<div style="display:flex;justify-content:flex-end">，
// 要能直接當成.tb這個flex行的一般項目、跟其他按鈕排在同一行 ----
var renderFnSrc = extractFn('RVtrialRender');
assert(renderFnSrc.indexOf("doneBar.innerHTML='<button class=\"btn bs sm\" onclick=\"RVtrialToggleDone(") >= 0,
  '劃位試排尚未結束時，doneBar應該直接輸出一顆按鈕，不要再包一層獨立佔滿一行的div');
assert(renderFnSrc.indexOf('justify-content:flex-end') < 0,
  '不應該再用justify-content:flex-end這種讓按鈕獨立靠右佔一整行的舊寫法');
// 已結束的提示卡維持用flex-basis:100%強制獨立佔一行（內容比較長，用意不變）
assert(renderFnSrc.indexOf('flex-basis:100%') >= 0,
  '劃位試排已結束的提示卡應該用flex-basis:100%讓它在.tb裡維持獨立一整行');

// ---- RVtrialLegendRender()：底色說明要收成一個小標籤+hover彈窗，不是整排展開 ----
const vm = require('vm');
const sandbox = {};
sandbox.window = sandbox;
sandbox.RV_TRIAL_COLORS = {
  keepName: { label:'原班續報（紅字）', bg:'#fff', fg:'#C62828' },
  switchin: { label:'換班生（候補遞補進來）', bg:'#FFE0B2', fg:'#C62828' },
  transferIn: { label:'換館生（候補遞補進來）', bg:'#EEF4FB', fg:'#3370C4' },
  backHome: { label:'候補沒成功回原班', bg:'#fff', fg:'#722ED1' },
  switched: { label:'已換班成功（原班下方備註橘字）', bg:'#fff', fg:'#E65100' }
};
sandbox.RV_TRIAL_NEW_STATUS = {
  newStu: { label:'新生', bg:'#E8F5E9', fg:'#2E7D32' }
};
var legendEl = { innerHTML: '' };
var legendLabelEl = null;
var tipEl = { style:{}, innerHTML:'' };
var elements = { 'rv-trial-legend': legendEl };
sandbox.document = {
  getElementById: function(id){
    if(id === 'rv-trial-legend-label') return legendLabelEl;
    if(id === 'rv-legend-tip') return elements['rv-legend-tip'];
    return elements[id];
  },
  createElement: function(){ var e = { style:{}, addEventListener:function(evt,fn){ e['_on'+evt]=fn; } }; return e; },
  body: { appendChild: function(el){ elements['rv-legend-tip'] = el; } }
};
vm.createContext(sandbox);
vm.runInContext(extractFn('RVtrialLegendRender'), sandbox);
// 模擬innerHTML賦值後，馬上能用getElementById('rv-trial-legend-label')查到
// 新建的span（真實瀏覽器裡innerHTML賦值後子節點就能立刻查詢得到，這裡用一
// 個簡化的fake element手動模擬同樣效果）
var origInnerHTMLDesc = Object.getOwnPropertyDescriptor(legendEl, 'innerHTML');
Object.defineProperty(legendEl, 'innerHTML', {
  get: function(){ return this._html || ''; },
  set: function(v){
    this._html = v;
    legendLabelEl = { addEventListener: function(evt, fn){ legendLabelEl['_on'+evt]=fn; }, getBoundingClientRect: function(){ return { left:100, bottom:40 }; } };
  }
});
sandbox.RVtrialLegendRender();
assert(legendEl._html.indexOf('底色說明') >= 0 && legendEl._html.indexOf('rv-trial-legend-label') >= 0,
  '底色說明應該收成一個帶id=rv-trial-legend-label的小標籤');
assert(legendEl._html.indexOf('原班續報（紅字）') < 0,
  '底色說明的小標籤本身不應該再直接展開列出每一種顏色說明的文字，要改放進hover彈窗裡');
assert(elements['rv-legend-tip'] && elements['rv-legend-tip'].innerHTML.indexOf('原班續報（紅字）') >= 0,
  '完整的底色說明文字應該放進hover彈窗(rv-legend-tip)裡');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
