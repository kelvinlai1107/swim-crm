// Round AT：劃位試排切換西屯/北屯館，原本是下拉選單，改成兩顆直接點選的
// 按鈕（跟班級管理cmSetHall、正式生名單formalSetHall既有的切館按鈕一樣
// 的用法），點哪顆就切到哪一館、並且要有active樣式標示目前選中的館別。
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

// ---- 1. 原本的<select id="rv-trial-hall">下拉選單要拿掉 ----
assert(html.indexOf('<select class="fs" id="rv-trial-hall"') < 0,
  '原本切館用的<select id="rv-trial-hall">下拉選單應該被拿掉');

// ---- 2. 改成兩顆按鈕，各自切到西屯/北屯館 ----
assert(html.indexOf('data-rvhall="X"') >= 0, '要有西屯館的切換按鈕(data-rvhall="X")');
assert(html.indexOf('data-rvhall="B"') >= 0, '要有北屯館的切換按鈕(data-rvhall="B")');
assert(/<button class="formal-hall-btn active" data-rvhall="X" onclick="RVtrialSetHall\(this,'X'\)">西屯館<\/button>/.test(html),
  '西屯館按鈕預設要是active（劃位試排預設顯示西屯館，跟hall變數預設值\'X\'一致）');
assert(/<button class="formal-hall-btn" data-rvhall="B" onclick="RVtrialSetHall\(this,'B'\)">北屯館<\/button>/.test(html),
  '北屯館按鈕要能呼叫RVtrialSetHall(this,\'B\')切館');

// ---- 3. 仍然保留一個id="rv-trial-hall"的元素、且有.value屬性，這樣
// RVtrialRender()等既有讀取hall的程式碼(document.getElementById('rv-trial-hall').value)
// 完全不用改，風險最小 ----
assert(/<input type="hidden" id="rv-trial-hall" value="X">/.test(html),
  '要保留一個隱藏的id="rv-trial-hall"欄位存目前選中的館別，讓既有讀取hall的程式碼不用改');

// ---- 4. RVtrialSetHall(btn, hall)：要更新隱藏欄位的值、切換按鈕的active
// 樣式、並且重新渲染劃位試排畫面 ----
assert(html.indexOf('function RVtrialSetHall(btn, hall)') >= 0, '要有RVtrialSetHall(btn, hall)函式');
const start = html.indexOf('function RVtrialSetHall(btn, hall)');
const fnSrc = html.slice(start, start + 500);
assert(fnSrc.indexOf("getElementById('rv-trial-hall')") >= 0, 'RVtrialSetHall要更新隱藏欄位rv-trial-hall的值');
assert(fnSrc.indexOf('el.value = hall') >= 0, 'RVtrialSetHall要把隱藏欄位的value設成點的那一館');
assert(fnSrc.indexOf("querySelectorAll('[data-rvhall]')") >= 0, 'RVtrialSetHall要先把兩顆按鈕的active樣式都清掉');
assert(fnSrc.indexOf("classList.remove('active')") >= 0, 'RVtrialSetHall要清掉舊的active樣式');
assert(fnSrc.indexOf("classList.add('active')") >= 0, 'RVtrialSetHall要幫剛點的那顆按鈕加上active樣式');
assert(fnSrc.indexOf('RVtrialRender()') >= 0, 'RVtrialSetHall切館後要重新渲染劃位試排畫面');

// ---- 5. 既有讀取hall的3個地方都還在、都還是讀rv-trial-hall的value，
// 沒有被這次改動動到 ----
const hallReadCount = (html.match(/\(document\.getElementById\('rv-trial-hall'\)\|\|\{\}\)\.value \|\| 'X'/g) || []).length;
assert(hallReadCount === 3, '既有讀取rv-trial-hall的3個地方(RVtrialRender/_trialSyncAssignment/其他)都應該維持不變，實際找到' + hallReadCount + '處');

// ---- 6(2026-12-29新增)：班級管理(cmSetHall)/正式生名單(formalSetHall)
// 切館時，用的是querySelectorAll('.formal-hall-btn')整批清掉active，沒有
// 排除劃位試排這兩顆按鈕（共用同一個CSS class），導致Kelvin切了別的分頁
// 的館別、或剛進劃位試排分頁時，西屯/北屯這兩顆按鈕會變成都沒有反藍。
// RVtrialRender()每次重畫畫面時都要自己把active樣式對齊回目前真正的hall
// 值，不依賴其他地方有沒有正確維護這個class ----
const rvStart = html.indexOf('function RVtrialRender()');
const rvSrc = html.slice(rvStart, rvStart + 800);
assert(rvSrc.indexOf("querySelectorAll('[data-rvhall]')") >= 0,
  'RVtrialRender()要自己重新同步兩顆切館按鈕的active樣式，不要依賴別處(cmSetHall/formalSetHall)有沒有正確維護');
assert(rvSrc.indexOf("classList.toggle('active'") >= 0,
  '要用classList.toggle依照目前的hall值決定active，不管畫面被誰清過');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
