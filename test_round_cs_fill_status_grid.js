// Round CS：續報表單填寫新增「填單狀況一覽」檢視——Kelvin反映想用像劃位
// 試排那種課表方式（星期＋時段為軸、班別為格子），一目了然看到每班學生
// 的填表/追蹤狀態，不用在列表檢視裡一筆一筆翻。規則：
// 1) 未填表的學員，姓名後面加註「（未填）」（沿用劃位試排既有的未填標記
//    文字），點擊可以直接開啟這個人的追蹤紀錄編輯(RVfollowupOpen)
// 2) 已填表但還沒有filled:true追蹤紀錄(尚未訊息確認)的學員，姓名後面加
//    註「（未確認）」，一樣點擊可以開啟追蹤紀錄編輯
// 3) 已填表且已經訊息確認(有filled:true紀錄)的學員，不加註任何文字、也
//    不能點擊
// 4) 這個檢視跟原本的列表檢視用按鈕切換，各自有獨立容器；還有西屯/北屯
//    切館按鈕（跟劃位試排共用同一套active樣式）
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

// ---- Part 1：原始碼靜態檢查——HTML結構要有列表/網格兩個檢視容器、切換
// 按鈕，以及網格檢視自己的西屯/北屯切館按鈕 ----
assert(html.indexOf('id="rv-form-view-list"') >= 0, '要有「列表檢視」切換按鈕(rv-form-view-list)');
assert(html.indexOf('id="rv-form-view-grid"') >= 0, '要有「填單狀況一覽」切換按鈕(rv-form-view-grid)');
assert(/onclick="RVformViewSet\('list'\)"/.test(html), '列表檢視按鈕要能呼叫RVformViewSet(\'list\')');
assert(/onclick="RVformViewSet\('grid'\)"/.test(html), '填單狀況一覽按鈕要能呼叫RVformViewSet(\'grid\')');
assert(html.indexOf('id="rv-form-list-view"') >= 0, '原本的篩選列+表格要包進獨立容器rv-form-list-view');
assert(html.indexOf('id="rv-form-grid-view"') >= 0, '新的課表式檢視要有獨立容器rv-form-grid-view');
assert(html.indexOf('id="rv-form-grid-body"') >= 0, '課表式檢視要有自己的渲染容器rv-form-grid-body');
assert(html.indexOf('data-rvformgridhall="X"') >= 0, '填單狀況一覽要有西屯館切換按鈕');
assert(html.indexOf('data-rvformgridhall="B"') >= 0, '填單狀況一覽要有北屯館切換按鈕');
assert(/<input type="hidden" id="rv-form-grid-hall" value="X">/.test(html), '要有隱藏欄位記錄目前選中的館別，預設西屯');
assert(html.indexOf('function RVformViewSet(') >= 0, '要有RVformViewSet函式');
assert(html.indexOf('function RVformGridSetHall(') >= 0, '要有RVformGridSetHall函式');
assert(html.indexOf('function RVformStatusGridRender(') >= 0, '要有RVformStatusGridRender函式');
// 原本的篩選器/表格內容不能被刪掉，只是換了個容器包起來
assert(html.indexOf('id="rv-form-body"') >= 0, '原本列表檢視的表格內容(rv-form-body)不應該被刪掉');
assert(html.indexOf('id="rv-form-hall"') >= 0, '原本列表檢視的館別篩選(rv-form-hall)不應該被刪掉');
// 不能有重複的style屬性(先前自查抓到的bug：onclick跟style合併寫法會讓
// 同一個<div>疊出兩個style屬性，瀏覽器只認第一個，後面的樣式全部失效)
const gridRenderStart = html.indexOf('function RVformStatusGridRender(');
const gridRenderEnd = html.indexOf('\nfunction ', gridRenderStart + 30);
const gridRenderSrc = html.slice(gridRenderStart, gridRenderEnd > 0 ? gridRenderEnd : gridRenderStart + 6000);
// 2026-12-31修正：加了_dayOverlayInject()之後，這個檢查又誤判了一次——
// _dayOverlayInject()內部有一行『openTag.replace(/style="([^"]*)"/, function(m,s){
// return \'style="\'+s+...` 這種「用正規表示式找出style屬性、在它的值後面接文字」
// 的寫法，源碼裡同一行本來就會出現兩次style="（一次是regex literal本身
// 的一部分、一次是replace的替換字串），這是合法、經過驗證的既有寫法
// (劃位試排RVtrialRender本來就有一模一樣的_dayOverlayInject，test_round_
// aq_day_separator_overlay.js已經驗證過它的行為正確)，不是真的產生重複
// style屬性的bug。改成排除「前面緊接著/」的style="（代表這是regex literal
// 的開頭，不是真的HTML字串），只抓真正像是兩個字串樣板疊在一起的情況
assert(!/(?<!\/)style="[^"\n]*"[^>\n]*style="/.test(gridRenderSrc), 'RVformStatusGridRender產生的HTML不應該讓同一個標籤出現兩個style屬性（排除comment跨行誤判、以及_dayOverlayInject內部regex literal的合法寫法，只檢查同一行內真正的字串樣板）');

// ---- Part 2：功能測試(VM執行)——實際渲染出來的網格內容要正確反映已填/
// 未填/已確認/未確認狀態，並且點擊事件要connect到正確的roster key ----
const vm = require('vm');
const sandbox = {};
sandbox.window = sandbox;
sandbox._curSeason = '27S1';
sandbox._msalEmail = 'yuna0219@lalasobaby.com';
const store = {};
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; }
};
vm.createContext(sandbox);
vm.runInContext(
  extractFn('_rvClassLetters') + '\n' +
  extractFn('_rvStuMatchKey') + '\n' +
  extractFn('_rvGetStuMatch') + '\n' +
  extractFn('_rvSetStuMatch') + '\n' +
  extractFn('_trialDedupedByName') + '\n' +
  extractFn('_trialDedupedByNameForSeat') + '\n' +
  extractFn('_rvBuildFormalRoster') + '\n' +
  extractFn('_rvMatchRoster') + '\n' +
  extractFn('_rvFollowupKey') + '\n' +
  extractFn('_rvGetFollowows_placeholder_unused'.replace('_rvGetFollowows_placeholder_unused','_rvGetFollowups')) + '\n' +
  extractFn('_rvSetFollowups') + '\n' +
  extractFn('_rvGetFollowupList') + '\n' +
  extractFn('_rvAddFollowup'),
  sandbox
);

sandbox.RV_RAW = [];
sandbox.RV_CHOICES = {};
// 西屯館上一季班表：二 09:30 A班 CP老師（王小明/陳小美），三 15:00 B班
// 小美老師（林小華）；北屯館沒有班表資料（測試「這一館沒有資料」的情況）
sandbox._rvPrevSeasonSlots = function (h) {
  if (h === 'X') {
    return [
      { day: '二', time: '09:30', cls: 'A', teacher: 'CP', students: [{ name: '王小明' }, { name: '陳小美' }] },
      { day: '三', time: '15:00', cls: 'B', teacher: '小美老師', students: [{ name: '林小華' }] }
    ];
  }
  return [];
};

// 陳小美、林小華已填表；王小明還沒填
sandbox.RV_RAW.push({ name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子A', submit: '2026-12-01 10:00', wls: [] });
sandbox.RV_RAW.push({ name: '林小華', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 11:00', wls: [] });

const roster = sandbox._rvBuildFormalRoster();
const chenKey = roster.find(r => r.name === '陳小美').key;
const linKey = roster.find(r => r.name === '林小華').key;
const wangKey = roster.find(r => r.name === '王小明').key;

// 林小華已經訊息確認過（有一筆filled:true的追蹤紀錄）；陳小美還沒有
sandbox._rvAddFollowup('27S1', linKey, '已訊息確認續報方案', true);

// ---- DOM stub：只實作RVformStatusGridRender/RVformViewSet/RVformGridSetHall
// 實際會用到的document方法 ----
function makeClassList(){
  const set = {};
  return {
    add(c){ set[c]=true; },
    remove(c){ delete set[c]; },
    toggle(c,v){ if(v===undefined) v=!set[c]; if(v) set[c]=true; else delete set[c]; },
    contains(c){ return !!set[c]; },
    _set: set
  };
}
const els = {};
els['rv-form-grid-hall'] = { value: 'X' };
els['rv-form-grid-body'] = { innerHTML: '' };
els['rv-form-view-list'] = { className: 'btn sm bp' };
els['rv-form-view-grid'] = { className: 'btn sm bs' };
els['rv-form-list-view'] = { style: { display: '' } };
els['rv-form-grid-view'] = { style: { display: 'none' } };
const hallBtnX = { classList: makeClassList(), getAttribute(n){ return n==='data-rvformgridhall' ? 'X' : null; } };
const hallBtnB = { classList: makeClassList(), getAttribute(n){ return n==='data-rvformgridhall' ? 'B' : null; } };
hallBtnX.classList.add('active');

sandbox.document = {
  getElementById: (id) => els[id],
  querySelectorAll: (sel) => (sel === '[data-rvformgridhall]') ? [hallBtnX, hallBtnB] : []
};

vm.runInContext(
  extractFn('RVformViewSet') + '\n' + extractFn('RVformGridSetHall') + '\n' + extractFn('RVformStatusGridRender'),
  sandbox
);

// ---- 渲染西屯館的網格 ----
sandbox.RVformStatusGridRender();
let gridHtml = els['rv-form-grid-body'].innerHTML;

assert(gridHtml.indexOf('王小明') >= 0 && gridHtml.indexOf('陳小美') >= 0 && gridHtml.indexOf('林小華') >= 0,
  '西屯館網格應該要顯示A班(王小明/陳小美)跟B班(林小華)的全部學員');
assert(gridHtml.indexOf('週二') >= 0 && gridHtml.indexOf('週三') >= 0, '應該要有週二/週三的日期欄位標題（劃位試排同一套星期軸）');
assert(gridHtml.indexOf('09:30') >= 0 && gridHtml.indexOf('15:00') >= 0, '應該要有對應的時段列');

// 找「畫面上實際顯示」的姓名出現位置，不是onclick屬性字串裡順便帶到的
// 那個roster key(key裡面也包含姓名文字，indexOf('王小明')如果不小心抓到
// 屬性裡的那個，視窗範圍會抓錯地方)——用「>姓名」這個組合定位，只有真正
// 渲染出來的文字節點前面才會緊接著標籤的收尾'>'
function findDisplayIdx(name){
  return gridHtml.indexOf('>' + name);
}

// 王小明未填 -> （未填），可點擊連到RVfollowupOpen(wangKey)
const wangIdx = findDisplayIdx('王小明');
assert(wangIdx >= 0, '網格裡應該找得到「畫面上顯示」的王小明文字節點');
const wangSnippet = gridHtml.slice(Math.max(0, wangIdx - 300), wangIdx + 60);
assert(wangSnippet.indexOf('（未填）') >= 0, '王小明還沒填表，姓名後面應該要加註「（未填）」：' + wangSnippet);
assert(wangSnippet.indexOf("onclick=\"RVfollowupOpen('" + wangKey + "')\"") >= 0,
  '王小明的（未填）要能點擊開啟追蹤紀錄，onclick要connect到正確的roster key：' + wangKey);
assert(wangSnippet.indexOf('cursor:pointer') >= 0, '王小明這一列要有cursor:pointer提示可以點擊');

// 陳小美已填但還沒訊息確認 -> （未確認），可點擊
const chenIdx = findDisplayIdx('陳小美');
assert(chenIdx >= 0, '網格裡應該找得到「畫面上顯示」的陳小美文字節點');
const chenSnippet = gridHtml.slice(Math.max(0, chenIdx - 300), chenIdx + 60);
assert(chenSnippet.indexOf('（未確認）') >= 0, '陳小美已填表但還沒訊息確認，姓名後面應該要加註「（未確認）」：' + chenSnippet);
// 2026-12-30修正：已填表但未確認的，現在點擊要開「編輯填表資料」視窗
// (RVstuEditOpen)，不是獨立的追蹤紀錄視窗(RVfollowupOpen)——「追蹤歷程
// （填表後）」的新增/編輯已經搬進編輯填表資料視窗最下面了
assert(chenSnippet.indexOf("onclick=\"RVstuEditOpen('陳小美','2026-12-01 10:00')\"") >= 0,
  '陳小美的（未確認）要能點擊開啟「編輯填表資料」視窗，onclick要connect到正確的姓名/填單時間：' + chenSnippet);

// 林小華已填且已確認 -> 不加註任何文字，也不能點擊
const linIdx = findDisplayIdx('林小華');
assert(linIdx >= 0, '網格裡應該找得到「畫面上顯示」的林小華文字節點');
const linSnippet = gridHtml.slice(Math.max(0, linIdx - 300), linIdx + 80);
assert(linSnippet.indexOf('（未填）') < 0 && linSnippet.indexOf('（未確認）') < 0,
  '林小華已填表且已經訊息確認，不應該出現任何（未填）/（未確認）的文字：' + linSnippet);
assert(linSnippet.indexOf('onclick=') < 0,
  '林小華已經確認完畢，這一列不應該有onclick（不能點擊）：' + linSnippet);

// ---- 切換到北屯館：上一季沒有班表資料，要顯示提示文字 ----
sandbox.RVformGridSetHall(hallBtnB, 'B');
assert(els['rv-form-grid-hall'].value === 'B', 'RVformGridSetHall應該要把隱藏欄位的值切成B');
assert(hallBtnB.classList.contains('active') && !hallBtnX.classList.contains('active'),
  '切到北屯館之後，北屯按鈕要有active樣式、西屯按鈕要移除active樣式');
assert(els['rv-form-grid-body'].innerHTML.indexOf('沒有班表資料') >= 0,
  '北屯館沒有上一季班表資料時，應該顯示提示文字，而不是空白或報錯');

// ---- RVformViewSet：切換列表/網格檢視 ----
sandbox.RVformViewSet('grid');
assert(els['rv-form-list-view'].style.display === 'none', '切到「填單狀況一覽」時，列表檢視容器應該要隱藏');
assert(els['rv-form-grid-view'].style.display === '', '切到「填單狀況一覽」時，網格檢視容器應該要顯示');
assert(els['rv-form-view-grid'].className.indexOf('bp') >= 0, '切到網格檢視時，「填單狀況一覽」按鈕應該要變成主要(bp)樣式');
assert(els['rv-form-view-list'].className.indexOf('bs') >= 0, '切到網格檢視時，「列表檢視」按鈕應該要變成次要(bs)樣式');

sandbox.RVformViewSet('list');
assert(els['rv-form-list-view'].style.display === '', '切回「列表檢視」時，列表檢視容器應該要顯示');
assert(els['rv-form-grid-view'].style.display === 'none', '切回「列表檢視」時，網格檢視容器應該要隱藏');
assert(els['rv-form-view-list'].className.indexOf('bp') >= 0, '切回列表檢視時，「列表檢視」按鈕應該要變成主要(bp)樣式');
assert(els['rv-form-view-grid'].className.indexOf('bs') >= 0, '切回列表檢視時，「填單狀況一覽」按鈕應該要變成次要(bs)樣式');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
