// Round AG：新分頁「續報表單填寫」—— 列出上一季正式生名單逐人的填表狀況
// (已填/未填)＋填表率統計，並且讓未填的學員可以直接在 CRM 代填（不經過
// SurveyCake），代填若是門市老師經手要註明「門市老師代填」
const fs = require('fs');
const vm = require('vm');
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

const sandbox = {};
sandbox.window = sandbox;
sandbox.alert = (m) => { sandbox._lastAlert = m; };
const store = {};
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; }
};
sandbox._curSeason = '27S1';
sandbox.CLS_TC = {};
sandbox._rvPrevSeasonSeat = function(h){ return []; };
sandbox.HCL = { '西屯': 't-bl', '北屯': 't-pu' };
sandbox.RV_MATCH_NONE_LABEL = '（查無此人）';
sandbox.RV_EDIT_HALL_OPTS = ['西屯', '北屯'];
sandbox.RV_EDIT_CLASS_OPTS = ['親子A', '親子B', '幼兒C', '幼兒D', '兒童E', '兒童F'];
sandbox.RV_EDIT_DAY_OPTS = ['二', '三', '四', '五', '六'];
sandbox.RV_CHOICES = {};

// 西屯：王小明(未填)、陳小美(已填，原班續報)；北屯：李昊澤(未填)、張小華(已填，門市老師代填)
sandbox._rvPrevSeasonSlots = function (h) {
  if (h === 'X') {
    return [
      { day: '二', time: '09:30', cls: 'A', teacher: 'CP', students: [{ name: '王小明' }] },
      { day: '三', time: '15:00', cls: 'B', teacher: '小美老師', students: [{ name: '陳小美' }] }
    ];
  }
  if (h === 'B') {
    return [
      { day: '二', time: '11:40', cls: 'A', teacher: 'CP', students: [{ name: '李昊澤' }] },
      { day: '四', time: '16:20', cls: 'C', teacher: 'Lisa', students: [{ name: '張小華' }] }
    ];
  }
  return [];
};

sandbox.RV_RAW = [
  { name: '陳小美', hall: '西屯', plan: 'same', fallback: '', cur_cls: 'B', submit: '2026-12-20 10:00:00', wls: [] },
  { name: '張小華', hall: '北屯', plan: 'change', fallback: '', cur_cls: 'C', submit: '2026-12-26 13:01:00', wls: [], source: 'manual', proxy_teacher: true }
];

const elements = {
  'rv-form-hall': { value: '' },
  'rv-form-status': { value: '' },
  'rv-form-q': { value: '' },
  'rv-form-stats': { innerHTML: '' },
  'rv-form-body': { innerHTML: '' },
  'rv-form-th-wl': { textContent: '' },
  'rv-form-th-fb': { textContent: '' },
  'rv-form-th-submit': { textContent: '' }
};
sandbox.document = {
  getElementById: (id) => elements[id],
  createElement: () => ({ classList: { add(){}, remove(){} } }),
  body: { appendChild: () => {} }
};

const code =
  extractFn('_rvClassLetters') + '\n' +
  extractFn('_rvBuildFormalRoster') + '\n' +
  extractFn('_rvHistTagsHtml') + '\n' +
  extractFn('_trialDedupedByName') + '\n' +
  extractFn('_trialDedupedByNameForSeat') + '\n' +
  extractFn('_rvStuMatchKey') + '\n' +
  extractFn('_rvGetStuMatch') + '\n' +
  extractFn('_rvSetStuMatch') + '\n' +
  extractFn('_rvMatchRoster') + '\n' +
  extractFn('_rvStuStats') + '\n' +
  extractFn('RVformFillRender') + '\n' +
  extractFn('RVgetRawEntry') + '\n' +
  extractFn('RVstuEditOpen') + '\n' +
  extractFn('_rvEditOpenCommon') + '\n' +
  extractFn('RVformFillOpen') + '\n' +
  extractFn('RVstuEditRender') + '\n' +
  extractFn('_rvEditSetPlan') + '\n' +
  extractFn('RVstuEditSave') + '\n' +
  extractFn('_rvEntryKey') + '\n' +
  extractFn('_rvTombstoneKey') + '\n' +
  extractFn('_rvGetTombstones') + '\n' +
  extractFn('_rvSetTombstones') + '\n' +
  extractFn('_rvTombstoneAt') + '\n' +
  extractFn('_rvMarkDeleted') + '\n' +
  extractFn('_rvSaveChoices') + '\n' +
  extractFn('RVdupsDeleteEntry') + '\n' +
  extractFn('RVstuDeleteEntry') + '\n' +
  extractFn('_rvFmtDeletedAt') + '\n' +
  extractFn('_rvFollowupKey') + '\n' +
  extractFn('_rvGetFollowups') + '\n' +
  extractFn('_rvSetFollowups') + '\n' +
  extractFn('_rvGetFollowupList') + '\n' +
  extractFn('_rvLatestFollowup') + '\n' +
  extractFn('_rvAddFollowup') + '\n';

vm.createContext(sandbox);
vm.runInContext(code, sandbox);

// ---- RVformFillRender()：基本列表 ----
sandbox.RVformFillRender();
var body = elements['rv-form-body'].innerHTML;
assert(body.indexOf('王小明') >= 0 && body.indexOf('代填續報') >= 0, '未填的王小明要出現「代填續報」按鈕');
assert(body.indexOf('陳小美') >= 0 && body.indexOf('已填') >= 0, '已填的陳小美要標示「已填」');
assert(body.indexOf('原班續報') >= 0, '陳小美的方案(原班續報)要顯示出來');
assert(body.indexOf('門市老師代填') >= 0, '張小華是門市老師代填的紀錄，要標示「門市老師代填」');
assert(body.indexOf('李昊澤') >= 0 && body.indexOf('未填') >= 0, '北屯未填的李昊澤也要出現');

var statsHtml = elements['rv-form-stats'].innerHTML;
assert(statsHtml.indexOf('1/2') >= 0, '西屯跟北屯應該都是 1/2 已填（各兩人各填一人）：' + statsHtml.match(/\d\/\d/g));

// ---- 篩選：只看西屯 ----
elements['rv-form-hall'] = { value: '西屯' };
sandbox.RVformFillRender();
var xOnly = elements['rv-form-body'].innerHTML;
assert(xOnly.indexOf('李昊澤') < 0, '篩西屯時不應該出現北屯的李昊澤');
assert(xOnly.indexOf('王小明') >= 0, '篩西屯時王小明還在');
elements['rv-form-hall'] = { value: '' };

// ---- 篩選：只看未填 ----
elements['rv-form-status'] = { value: 'unfilled' };
sandbox.RVformFillRender();
var unfilledOnly = elements['rv-form-body'].innerHTML;
assert(unfilledOnly.indexOf('陳小美') < 0, '篩未填時不應該出現已填的陳小美');
assert(unfilledOnly.indexOf('王小明') >= 0 && unfilledOnly.indexOf('李昊澤') >= 0, '篩未填時王小明、李昊澤都要在');
// 2026-12-29新增：Kelvin反映篩「未填」時，表格標題還是舊的「候補班別與時段
// 志願/後備方案/填單時間」，跟內容（追蹤時間/追蹤內容/追蹤人）對不上
assert(elements['rv-form-th-wl'].textContent === '最近追蹤時間', '篩未填時，候補班別與時段志願那欄標題要換成「最近追蹤時間」');
assert(elements['rv-form-th-fb'].textContent === '追蹤內容', '篩未填時，後備方案那欄標題要換成「追蹤內容」');
assert(elements['rv-form-th-submit'].textContent === '追蹤人', '篩未填時，填單時間那欄標題要換成「追蹤人」');
elements['rv-form-status'] = { value: '' };
sandbox.RVformFillRender();
assert(elements['rv-form-th-wl'].textContent === '候補班別與時段志願', '篩回「全部」時，標題要換回「候補班別與時段志願」');
assert(elements['rv-form-th-fb'].textContent === '後備方案', '篩回「全部」時，標題要換回「後備方案」');
assert(elements['rv-form-th-submit'].textContent === '填單時間', '篩回「全部」時，標題要換回「填單時間」');

// ---- RVformFillOpen()：未填學員代填，開啟當下不應該馬上寫進 RV_RAW ----
var roster = sandbox._rvBuildFormalRoster();
var wangKey = roster.find(function(r){ return r.name === '王小明'; }).key;
var rawCountBefore = sandbox.RV_RAW.length;
sandbox.RVformFillOpen(wangKey);
assert(sandbox.RV_RAW.length === rawCountBefore, '按下「代填續報」開啟表單當下，還不應該真的寫進 RV_RAW（要等儲存）');
assert(sandbox._rvEditIsNew === true, '代填開出來的應該標記成一筆新草稿');
assert(sandbox._rvEditEntry.name === '王小明', '草稿姓名應該是王小明');
assert(sandbox._rvEditEntry.hall === '西屯', '草稿館別應該是西屯（取自正式生名單）');
assert(sandbox._rvEditEntry.plan === 'same', '草稿預設方案是原班續報，讓 Kelvin 之後可以改');
assert(sandbox._rvEditEntry.source === 'manual', '草稿要標記來源是手動建立，不是問卷/Webhook');
assert(sandbox._rvEditEntry.proxy_teacher === false, '草稿預設不是門市老師代填，要勾選才算');

// ---- 儲存草稿：這時候才真的 push 進 RV_RAW，且可以勾選「門市老師代填」 ----
elements['rv-edit-fb'] = { value: '' };
elements['rv-edit-proxy'] = { checked: true };
elements['rv-edit-match-inp'] = { value: '' };
sandbox.RVrebuildDups = function(){};
sandbox.RVbuildWL = function(){};
sandbox._rvSaveRaw = function(){};
sandbox.RVstuRender = function(){};
sandbox.RVstuMatchRender = function(){};
sandbox.RVrender = function(){};
sandbox.RVrenderDups = function(){};
sandbox.document.querySelectorAll = () => [];
sandbox.RVrebuildDups = function(){};
sandbox._trialRenderCalls = 0;
sandbox.RVtrialRender = function(){ sandbox._trialRenderCalls++; };
sandbox.RVstuEditSave();
assert(sandbox.RV_RAW.length === rawCountBefore + 1, '按下「儲存」之後，草稿才真的寫進 RV_RAW');
assert(sandbox._trialRenderCalls === 1, '儲存填表資料後，劃位試排畫面（候補名單欄）也要跟著重畫，不然候補卡片的換班原因/候補志願改了不會馬上反映出來');
var savedWang = sandbox.RV_RAW[sandbox.RV_RAW.length - 1];
assert(savedWang.name === '王小明' && savedWang.proxy_teacher === true, '存檔後的王小明紀錄要標記門市老師代填=true（因為勾選了checkbox）');
assert(sandbox._rvEditIsNew === false, '儲存完畢後，草稿旗標要重設，避免下次誤判');

// ---- 已經有填表紀錄的人，代填按鈕不應該出現、點了也不會產生重複資料 ----
var rawCountAfterWang = sandbox.RV_RAW.length;
var chenKey = roster.find(function(r){ return r.name === '陳小美'; }).key;
sandbox.RVformFillOpen(chenKey);
assert(sandbox.RV_RAW.length === rawCountAfterWang, '陳小美已經有填表紀錄了，代填不應該產生第二筆重複資料');
assert(sandbox._rvEditIsNew === false, '已有填表紀錄的人應該走一般編輯（RVstuEditOpen），不是代填新草稿');

// ---- 代填時選「不續報」，不續報原因要存進 rest_reason，換班相關欄位要清空 ----
var liKey = roster.find(function(r){ return r.name === '李昊澤'; }).key;
var rawCountBeforeLi = sandbox.RV_RAW.length;
sandbox.RVformFillOpen(liKey);
assert(sandbox._rvEditEntry.name === '李昊澤', '這次代填的草稿應該是李昊澤');
sandbox._rvEditSetPlan('rest');
assert(sandbox._rvEditEntry.plan === 'rest', '方案應該已經改成不續報');
elements['rv-edit-fb'] = { value: '' };
elements['rv-edit-proxy'] = { checked: false };
elements['rv-edit-match-inp'] = { value: '' };
elements['rv-edit-rest-reason'] = { value: '這季要搬家，下季再回來上課' };
sandbox.RVstuEditSave();
assert(sandbox.RV_RAW.length === rawCountBeforeLi + 1, '李昊澤的代填儲存後應該新增一筆');
var savedLi = sandbox.RV_RAW[sandbox.RV_RAW.length - 1];
assert(savedLi.plan === 'rest', '儲存後方案應該是不續報');
assert(savedLi.rest_reason === '這季要搬家，下季再回來上課', '不續報原因應該存進 rest_reason：' + JSON.stringify(savedLi.rest_reason));
assert(savedLi.change_reason === '', '不續報的人換班原因應該是空字串');
assert(savedLi.wls.length === 0, '不續報的人不應該有候補志願');

// ---- 續報表單填寫列表：手動代填(張小華)的已填列要有「刪除代填」按鈕，
// 一般問卷回覆(陳小美)的已填列也要有刪除按鈕（字樣是單純的「刪除」）——
// 2026-12-29修正：這兩個分頁本來是「續報表單填寫」(只有manual代填才有
// 刪除按鈕)跟「學員志願總覽」(不分來源、每一列都有刪除按鈕)合併而來，
// 合併時誤把「學員志願總覽」原本每一列都有的刪除按鈕弄丟了，Kelvin反映
// 「每一筆資訊的刪除鍵不見了」就是這個，改回不限定來源都要有刪除按鈕 ----
elements['rv-form-hall'] = { value: '' };
elements['rv-form-status'] = { value: '' };
sandbox.RVformFillRender();
var bodyWithDel = elements['rv-form-body'].innerHTML;
assert(bodyWithDel.indexOf('刪除代填') >= 0, '張小華是手動代填(source==="manual")，已填列應該出現「刪除代填」按鈕');
var chenRowStart = bodyWithDel.indexOf('陳小美');
var chenRowEnd = bodyWithDel.indexOf('</tr>', chenRowStart);
var chenRow = bodyWithDel.slice(chenRowStart, chenRowEnd);
assert(chenRow.indexOf('刪除代填') < 0, '陳小美是正常問卷回覆(沒有 source==="manual")，按鈕字樣不應該是「刪除代填」');
assert(chenRow.indexOf('>刪除<') >= 0, '陳小美是正常問卷回覆，也應該要有單純字樣「刪除」的按鈕，不能完全沒有刪除按鈕：' + chenRow);
assert(chenRow.indexOf("RVstuDeleteEntry('陳小美'") >= 0, '陳小美那一列的刪除按鈕也要呼叫同一個RVstuDeleteEntry：' + chenRow);

// ---- 按下「刪除代填」：RVstuDeleteEntry 要真的從 RV_RAW 移除，且續報表單填寫
// 要重新整理，張小華變回「未填」 ----
sandbox.RVrender = function(){};
sandbox.RVstuRender = function(){};
sandbox._msalEmail = undefined;
sandbox.alert = () => {};
sandbox.confirm = () => true;
var rawCountBeforeDel = sandbox.RV_RAW.length;
sandbox.RVstuDeleteEntry('張小華', '2026-12-26 13:01:00');
assert(sandbox.RV_RAW.length === rawCountBeforeDel - 1, '刪除代填後 RV_RAW 應該少一筆');
assert(!sandbox.RV_RAW.some(function(e){ return e.name === '張小華'; }), '張小華的手動紀錄應該已經被刪除');
var tomb = sandbox._rvGetTombstones(sandbox._curSeason);
assert(Object.keys(tomb).length === 1, '刪除後應該留下一筆 tombstone，避免之後重新匯入 Excel 時被救回來');

sandbox.RVformFillRender();
var bodyAfterDel = elements['rv-form-body'].innerHTML;
assert(bodyAfterDel.indexOf('李昊澤') >= 0, '刪除代填不應該影響其他人（李昊澤還在）');
var liangRowStart = bodyAfterDel.indexOf('>張小華<');
// 張小華對應的北屯班級（四 16:20 C）那一列應該變回「未填」+「代填續報」
assert(bodyAfterDel.indexOf('未填') >= 0, '刪除代填之後，張小華原本的名額應該變回「未填」，可以重新代填或等家長自己填');

// ---- Round AM：續報表單填寫，已填的列整列可點擊開編輯視窗 ----
elements['rv-form-hall'] = { value: '' };
elements['rv-form-status'] = { value: '' };
sandbox.RVformFillRender();
var bodyClickable = elements['rv-form-body'].innerHTML;
var chenRowStart2 = bodyClickable.indexOf('陳小美');
var chenTrStart = bodyClickable.lastIndexOf('<tr', chenRowStart2);
var chenTrOpenTag = bodyClickable.slice(chenTrStart, bodyClickable.indexOf('>', chenTrStart) + 1);
assert(chenTrOpenTag.indexOf("onclick=\"RVstuEditOpen('陳小美','2026-12-20 10:00:00')\"") >= 0,
  '已填的陳小美那一列要整列可點擊開編輯視窗：' + chenTrOpenTag);
assert(chenTrOpenTag.indexOf('cursor:pointer') >= 0, '已填的列要有 cursor:pointer 的提示');
assert(bodyClickable.indexOf('>編輯<') < 0, '已填列原本獨立的「編輯」按鈕要拿掉，改成點整列');
var delIdx2 = bodyClickable.indexOf("刪除代填");
var delBtnStart = bodyClickable.lastIndexOf('<button', delIdx2);
assert(bodyClickable.slice(delBtnStart, delIdx2).indexOf('stopPropagation') >= 0,
  '「刪除代填」按鈕的 onclick 要先 stopPropagation，避免點刪除同時誤觸發整列的編輯視窗');

// ---- Round BF：2026-12-29 Kelvin反映未填表的人也要能追蹤（電訪/傳訊催填的
// 歷程），未填的列改成整列可點擊開「追蹤紀錄」視窗（不是編輯視窗），點「代填
// 續報」按鈕要stopPropagation避免誤觸發追蹤視窗 ----
// 王小明在這個測試檔前面已經被代填存檔過，這裡改用張小華（前面才剛被刪除代填、
// 變回未填）來驗證「未填」的列現在綁的是RVfollowupOpen，不是RVstuEditOpen
var zhangRowStart = bodyClickable.indexOf('張小華');
var zhangTrStart = bodyClickable.lastIndexOf('<tr', zhangRowStart);
var zhangTrOpenTag = bodyClickable.slice(zhangTrStart, bodyClickable.indexOf('>', zhangTrStart) + 1);
var zhangKeyForFollowup = roster.find(function(r){ return r.name === '張小華'; }).key;
assert(zhangTrOpenTag.indexOf("onclick=\"RVfollowupOpen('" + zhangKeyForFollowup + "')\"") >= 0,
  '未填的張小華那一列要整列可點擊開追蹤紀錄視窗：' + zhangTrOpenTag);
assert(zhangTrOpenTag.indexOf('cursor:pointer') >= 0, '未填的列也要有 cursor:pointer 的提示');
var zhangRowEnd = bodyClickable.indexOf('</tr>', zhangTrStart);
var zhangRowHtml = bodyClickable.slice(zhangTrStart, zhangRowEnd);
var proxyBtnIdx = zhangRowHtml.indexOf('代填續報');
var proxyBtnStart = zhangRowHtml.lastIndexOf('<button', proxyBtnIdx);
assert(zhangRowHtml.slice(proxyBtnStart, proxyBtnIdx).indexOf('stopPropagation') >= 0,
  '「代填續報」按鈕的 onclick 要先 stopPropagation，避免點按鈕時又誤觸發整列的追蹤視窗');
assert(zhangRowHtml.indexOf('尚無追蹤') >= 0,
  '張小華還沒有任何追蹤紀錄，未填列的追蹤三欄應該顯示「尚無追蹤」：' + zhangRowHtml);

// ---- Round BF：追蹤紀錄資料層——送出一筆追蹤之後要能查到最新一筆、而且
// 列表會顯示在未填那一列（取代原本一定是空白的候補班別/後備方案/填單時間
// 三欄） ----
sandbox._rvAddFollowup('27S1', zhangKeyForFollowup, '已傳Line訊息提醒，等待回覆');
var fuList = sandbox._rvGetFollowupList('27S1', zhangKeyForFollowup);
assert(fuList.length === 1, '送出一筆追蹤紀錄後應該查得到1筆');
assert(fuList[0].note === '已傳Line訊息提醒，等待回覆', '追蹤紀錄要存到填寫的內容');
assert(!!fuList[0].at, '追蹤紀錄要記錄時間');
sandbox.RVformFillRender();
var bodyAfterFu = elements['rv-form-body'].innerHTML;
var zhangTrStart2 = bodyAfterFu.lastIndexOf('<tr', bodyAfterFu.indexOf('張小華'));
var zhangRowEnd2 = bodyAfterFu.indexOf('</tr>', zhangTrStart2);
var zhangRowHtml2 = bodyAfterFu.slice(zhangTrStart2, zhangRowEnd2);
assert(zhangRowHtml2.indexOf('已傳Line訊息提醒，等待回覆') >= 0,
  '送出追蹤紀錄之後，未填列應該顯示最近一次追蹤內容：' + zhangRowHtml2);
assert(zhangRowHtml2.indexOf('尚無追蹤') < 0, '已經有追蹤紀錄了，不應該再顯示「尚無追蹤」');

// ---- Round BF：篩選列新增「尚未追蹤/已追蹤」篩選，只影響未填表的列 ----
// 2026-12-30更新：Kelvin反映篩選狀態是「全部」時追蹤狀態篩選器要整個隱藏
// 並重置殘留的選擇（見Round BY），所以這裡要先把篩選狀態切到「未填」，
// 篩選器才會真的生效、不會被RVformFillRender重置成空字串
elements['rv-form-status'] = { value: 'unfilled' };
elements['rv-followup-status'] = { value: 'tracked', style: {} };
sandbox.RVformFillRender();
var bodyTrackedOnly = elements['rv-form-body'].innerHTML;
assert(bodyTrackedOnly.indexOf('張小華') >= 0, '篩選「已追蹤」時，已經被追蹤過的張小華應該出現');
assert(bodyTrackedOnly.indexOf('陳小美') < 0, '篩選「已追蹤」時，已填表的陳小美不應該出現（篩選狀態是「未填」，已填表的人本來就不在列表裡）');
elements['rv-followup-status'] = { value: 'untracked', style: {} };
sandbox.RVformFillRender();
var bodyUntrackedOnly = elements['rv-form-body'].innerHTML;
assert(bodyUntrackedOnly.indexOf('張小華') < 0, '篩選「尚未追蹤」時，已經被追蹤過的張小華不應該出現');
elements['rv-followup-status'] = { value: '', style: {} };
elements['rv-form-status'] = { value: '' };

// ---- Round AM：編輯資料新增「特殊需求」欄位，門市老師可以自行填寫，跟方案
// (原班/換班/不續報)無關，存檔後要留在這筆資料上 ----
var chenKey2 = roster.find(function(r){ return r.name === '陳小美'; }).key;
sandbox.RVstuEditOpen('陳小美', '2026-12-20 10:00:00');
assert(sandbox._rvEditEntry.name === '陳小美', '打開的應該是陳小美這筆');
elements['rv-edit-fb'] = { value: '' };
elements['rv-edit-proxy'] = { checked: false };
elements['rv-edit-match-inp'] = { value: '' };
elements['rv-edit-special'] = { value: '會怕水，下水需要老師多留意' };
sandbox.RVstuEditSave();
var chenAfterSave = sandbox.RV_RAW.find(function(e){ return e.name === '陳小美'; });
assert(chenAfterSave.special_note === '會怕水，下水需要老師多留意', '儲存後特殊需求要存進 special_note：' + JSON.stringify(chenAfterSave.special_note));
assert(chenAfterSave.plan === 'same', '填特殊需求不應該影響原本的方案(原班續報)');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
