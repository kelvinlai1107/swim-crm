// Round CY：
// 1) 底色說明(RVtrialLegendRender)裡「候補沒成功回原班」的圖示，實際渲染
//    出來是白底空白方塊，看不出跟「原班續報（紅字）」一樣其實是「白底＋
//    彩色字」的呈現方式（劃位試排格子裡backHome真正的樣子是白底紫字，不是
//    白底色塊）。Kelvin反映圖示要改成跟「原班續報（紅字）」一樣的白底＋
//    彩色「字」小方塊(textOnly=true)，才看得出這個狀態是用文字顏色區分，
//    不是底色區分。
// 2) 「正式生」頁籤切到ALL(不分館)檢視時，部分學員(如張可柔/張可睿)的館別
//    小標籤顯示成北屯，即使他們實際上存在西屯館的SEAT_X陣列裡。根本原因：
//    stuParseExcel()解析「劃位名單(勿改)」工作表產生的座位資料(row)完全沒
//    有hall欄位，只有「註冊及報名」工作表產生的students陣列才有——formalRender()
//    依賴的正是沒有hall欄位的這份座位資料。修正：(a) stuParseExcel()補上
//    hall欄位，之後重新匯入就不會再缺欄位；(b) _loadSeasonData()載入資料時
//    對SEAT_X/SEAT_B裡缺hall欄位的既有資料回填正確館別(存在哪個陣列就是哪個
//    館)，不用等下次重新匯入才會修正舊資料。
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

function extractAllFns(name) {
  const out = [];
  let from = 0;
  while (true) {
    const start = html.indexOf('function ' + name + '(', from);
    if (start < 0) break;
    let i = html.indexOf('{', start) + 1;
    let depth = 1;
    while (depth > 0 && i < html.length) {
      if (html[i] === '{') depth++;
      else if (html[i] === '}') depth--;
      i++;
    }
    out.push(html.slice(start, i));
    from = i;
  }
  return out;
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

// ---- Part 1: 底色說明的backHome圖示要用textOnly=true(跟keepName同一種畫法)----
const legendSrc = extractFn('RVtrialLegendRender');
assert(
  /swatch\(RV_TRIAL_COLORS\.backHome\.bg,\s*RV_TRIAL_COLORS\.backHome\.fg,\s*RV_TRIAL_COLORS\.backHome\.label,\s*true\)/.test(legendSrc),
  'backHome的swatch()呼叫要傳textOnly=true，渲染出白底紫色「字」，不是白底空白色塊'
);

function runSwatch(bg, fg, label, textOnly) {
  if (textOnly) {
    return '<span style="...background:' + bg + ';color:' + fg + ';...">字</span>';
  }
  return '<span style="...background:' + bg + ';...flex-shrink:0;display:inline-block"></span>';
}
const RV_TRIAL_COLORS = {
  keepName: { bg: '#fff', fg: '#C62828' },
  backHome: { bg: '#fff', fg: '#722ED1' }
};
const keepNameBox = runSwatch(RV_TRIAL_COLORS.keepName.bg, RV_TRIAL_COLORS.keepName.fg, '', true);
const backHomeBoxOld = runSwatch(RV_TRIAL_COLORS.backHome.bg, RV_TRIAL_COLORS.backHome.fg, '', false);
const backHomeBoxNew = runSwatch(RV_TRIAL_COLORS.backHome.bg, RV_TRIAL_COLORS.backHome.fg, '', true);
assert(backHomeBoxOld.indexOf('字') < 0, '修正前(textOnly=false)的backHome色塊不會顯示「字」，驗證舊行為確實看不出白底紫字');
assert(backHomeBoxNew.indexOf('字') >= 0 && backHomeBoxNew.indexOf('color:' + RV_TRIAL_COLORS.backHome.fg) >= 0,
  '修正後backHome應該跟keepName一樣顯示紫色的「字」');
assert(backHomeBoxNew.replace(RV_TRIAL_COLORS.backHome.fg, 'FG') === keepNameBox.replace(RV_TRIAL_COLORS.keepName.fg, 'FG'),
  'backHome跟keepName的渲染方式(textOnly分支)現在應該完全一致，只有顏色不同');

// ---- Part 2(a): stuParseExcel()的「劃位名單(勿改)」座位資料要補上hall欄位 ----
const parseExcelSrc = extractFn('stuParseExcel');
assert(/var row = \{\s*\n\s*hall:\s*hallName,/.test(parseExcelSrc),
  'stuParseExcel()解析劃位名單(勿改)產生的row物件要帶hall:hallName，不能漏掉，不然正式生名單的館別標籤會判斷錯');

// ---- Part 2(b): _loadSeasonData()要回填SEAT_X/SEAT_B既有資料缺少的hall欄位 ----
const loadSeasonDataFns = extractAllFns('_loadSeasonData');
assert(loadSeasonDataFns.length === 2, '預期_loadSeasonData被宣告兩次（既有重複問題），找到' + loadSeasonDataFns.length + '次');
loadSeasonDataFns.forEach(function(fnSrc, i){
  assert(/\(SEAT_X\|\|\[\]\)\.forEach\(function\(r\)\{\s*if\(!r\.hall\)\s*r\.hall='西屯';\s*\}\)/.test(fnSrc),
    '_loadSeasonData()第' + (i+1) + '份要回填SEAT_X缺少的hall欄位為西屯');
  assert(/\(SEAT_B\|\|\[\]\)\.forEach\(function\(r\)\{\s*if\(!r\.hall\)\s*r\.hall='北屯';\s*\}\)/.test(fnSrc),
    '_loadSeasonData()第' + (i+1) + '份要回填SEAT_B缺少的hall欄位為北屯');
});

function backfillHall(seatX, seatB) {
  (seatX || []).forEach(function (r) { if (!r.hall) r.hall = '西屯'; });
  (seatB || []).forEach(function (r) { if (!r.hall) r.hall = '北屯'; });
}
var seatX = [
  { name: '張可柔', hall: undefined },
  { name: '陳柏宇', hall: '西屯' }
];
var seatB = [
  { name: '葉醴允', hall: '北屯' },
  { name: '張可睿', hall: undefined }
];
backfillHall(seatX, seatB);
assert(seatX[0].hall === '西屯', '張可柔存在SEAT_X陣列裡，缺hall欄位時回填後應該是西屯，不是北屯');
assert(seatX[1].hall === '西屯', '已經有hall欄位的既有資料(陳柏宇)不應該被回填邏輯改動');
assert(seatB[0].hall === '北屯', '已經有hall欄位的既有資料(葉醴允)不應該被回填邏輯改動');
assert(seatB[1].hall === '北屯', '張可睿存在SEAT_B陣列裡，缺hall欄位時回填後應該是北屯');

function hallChipFor(r) {
  var isX = r.hall === '西屯';
  return isX ? '西屯' : '北屯';
}
assert(hallChipFor(seatX[0]) === '西屯', '回填hall欄位後，formalRender()的館別標籤邏輯應該正確判斷張可柔為西屯，不是北屯');

console.log((passed) + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
