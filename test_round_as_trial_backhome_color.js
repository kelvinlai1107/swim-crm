// Round AS：劃位試排裡，原班續報的學員被拖去別的時段協調換班，如果繞了
// 一圈又被拖回原本那個班級/時段（Kelvin截圖舉的例子：林子暘），不應該再
// 顯示跟「候補名單換班進來的新生」一樣的橘底，改用淺紫色區分。另外，右
// 上角要新增一個所有底色對照的說明(RVtrialLegendRender)。
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

function extractLine(varName) {
  const re = new RegExp('var ' + varName + ' = [^;]*;');
  const m = re.exec(html);
  if (!m) throw new Error('line not found: var ' + varName);
  return m[0];
}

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

// ---- (1) isBackHome / switchinBg / switchinFg 這三行邏輯本身要對 ----
const RV_TRIAL_COLORS = {
  switchin: { bg: '#FFE0B2', fg: '#C62828' },
  backHome: { bg: '#EDE7F6', fg: '#6A1B9A' }
};
function evalDecision(r, sl) {
  const lines = extractLine('isBackHome') + '\n' + extractLine('switchinBg') + '\n' + extractLine('switchinFg') + '\nreturn {isBackHome:isBackHome, switchinBg:switchinBg, switchinFg:switchinFg};';
  const fn = new Function('r', 'sl', 'RV_TRIAL_COLORS', lines);
  return fn(r, sl, RV_TRIAL_COLORS);
}

// 林子暘的情境：原本坐在 A班 週三 10:40（movedFrom），後來被拖到別的時段，
// 繞了一圈又被拖回同一個 A班 週三 10:40——跟目前這個格子(sl)完全一樣
var backHomeCase = evalDecision(
  { movedFrom: { day: '三', time: '10:40', cls: 'A', teacher: 'MA' } },
  { day: '三', time: '10:40', cls: 'A', teacher: 'MA' }
);
assert(backHomeCase.isBackHome === true, '移動後又回到同一班級/時段，應該判定為isBackHome');
assert(backHomeCase.switchinBg === '#EDE7F6', '回到原班應該改用淺紫色底色，不是橘色');
assert(backHomeCase.switchinFg === '#6A1B9A', '回到原班的文字顏色也要跟著換成紫色系');

// 真的從候補名單換到別的班級/時段：movedFrom跟目前格子不一樣（或根本沒有
// movedFrom，是真的候補換班進來的新生）
var realSwitchinCase = evalDecision(
  { movedFrom: { day: '三', time: '10:40', cls: 'A', teacher: 'MA' } },
  { day: '四', time: '09:30', cls: 'C', teacher: 'Lisa' }
);
assert(realSwitchinCase.isBackHome === false, '移動到別的班級/時段，不應該判定為isBackHome');
assert(realSwitchinCase.switchinBg === '#FFE0B2', '真的換到別班應該維持原本的橘色底色');

var noMovedFromCase = evalDecision({ movedFrom: undefined }, { day: '三', time: '10:40', cls: 'A', teacher: 'MA' });
assert(noMovedFromCase.isBackHome === undefined || noMovedFromCase.isBackHome === null || noMovedFromCase.isBackHome === false,
  '沒有movedFrom(真的候補換班進來的新生)不應該被誤判成isBackHome');
assert(noMovedFromCase.switchinBg === '#FFE0B2', '沒有movedFrom的候補換班生，底色應該維持橘色');

// ---- (2) 右上角底色對照說明：legend容器存在、RVtrialLegendRender()有定義，
// 內容要涵蓋所有用得到的底色 ----
assert(html.indexOf('id="rv-trial-legend"') >= 0, '劃位試排工具列要有一個放底色說明的容器(rv-trial-legend)');
assert(html.indexOf('function RVtrialLegendRender()') >= 0, '要有RVtrialLegendRender()函式產生底色說明內容');
const legendSrc = extractFn('RVtrialLegendRender');
assert(legendSrc.indexOf('RV_TRIAL_COLORS.keepName') >= 0, '底色說明要包含「原班續報」的顏色');
assert(legendSrc.indexOf('RV_TRIAL_COLORS.switchin') >= 0, '底色說明要包含「換班生」的顏色');
assert(legendSrc.indexOf('RV_TRIAL_COLORS.backHome') >= 0, '底色說明要包含新增的「回到原班」淺紫色');
assert(legendSrc.indexOf('RV_TRIAL_NEW_STATUS') >= 0, '底色說明也要涵蓋「+新增新生」的新生/待確認新生/聯絡中新生三種顏色');
assert(html.indexOf('RVtrialLegendRender();') >= 0, 'RVtrialRender()畫面重畫時要連同底色說明一起重畫(呼叫RVtrialLegendRender)');

// ---- (3)(2026-12-29新增)：data-movedfrom屬性(原班資訊)要包含老師代號，
// 不是只有班級/星期/時段——Kelvin反映彈窗的原班資訊也要看得到是哪個老師 ----
function extractMfAttrLine() {
  // 不能用簡單的[^;]*;抓到結尾——這一行裡用到的HTML實體&quot;本身就包含一
  // 個分號，會在那邊被誤判成語句結尾，所以改成抓到這一行真正的結尾字樣
  // (': \'\';')為止
  const start = html.indexOf('var mfAttr = ');
  if (start < 0) throw new Error('mfAttr line not found');
  const endMarker = "+'\"') : '';";
  const end = html.indexOf(endMarker, start);
  if (end < 0) throw new Error('mfAttr line end marker not found');
  return html.slice(start, end + endMarker.length);
}
(function(){
  var mfLine = extractMfAttrLine();
  var fn = new Function('r', mfLine + '\nreturn mfAttr;');
  var out = fn({ movedFrom: { day:'五', time:'10:30', cls:'A', teacher:'MA' } });
  assert(out.indexOf('data-movedfrom="週五 10:30 A班 MA"') >= 0,
    'mfAttr要包含老師代號(MA)，格式跟全站其他地方一致：週X HH:MM Y班 老師代號，實際產生："' + out + '"');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
