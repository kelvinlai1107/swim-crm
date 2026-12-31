// Round BF：追蹤紀錄視窗（RVfollowupOpen/RVfollowupRender/RVfollowupSubmit）
// Kelvin反映門市老師對「未填表」（以及重複填表需要跟家長確認候補志願時段）
// 的學員會持續電訪/傳Line提醒催填，需要留下追蹤歷程：誰、什麼時候、追蹤了
// 什麼內容，同一個人可能被不同門市老師追蹤好幾次。這個測試檔驗證：
// 1) 視窗第一次開啟、還沒有任何追蹤紀錄時顯示「尚無追蹤紀錄」
// 2) 送出空白內容會擋下來，不能留下空白紀錄
// 3) 送出追蹤內容後會記錄時間/帳號(_msalEmail)/內容，並且立刻顯示在視窗裡
// 4) 同一個人被追蹤多次，歷程要完整保留、新的排最上面
// 5) 學員填表之後（變成已填），在編輯填表資料視窗(RVstuEditRender)裡要能
//    繼續看到填表前留下的追蹤歷程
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

const vm = require('vm');
const sandbox = {};
sandbox.window = sandbox;
sandbox._curSeason = '27S1';
sandbox._msalEmail = 'yoyo1128@lalasobaby.com';
sandbox.alert = function(m){ sandbox._lastAlert = m; };
const store = {};
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; }
};
vm.createContext(sandbox);
vm.runInContext(
  extractFn('_rvBuildFormalRoster') + '\n' +
  extractFn('_rvClassLetters') + '\n' +
  extractFn('_rvStuMatchKey') + '\n' +
  extractFn('_rvGetStuMatch') + '\n' +
  extractFn('_rvSetStuMatch') + '\n' +
  extractFn('_trialDedupedByName') + '\n' +
  extractFn('_rvMatchRoster') + '\n' +
  extractFn('_rvFmtDeletedAt') + '\n' +
  extractFn('_rvFollowupKey') + '\n' +
  extractFn('_rvGetFollowups') + '\n' +
  extractFn('_rvSetFollowups') + '\n' +
  extractFn('_rvGetFollowupList') + '\n' +
  extractFn('_rvLatestFollowup') + '\n' +
  extractFn('_rvAddFollowup'),
  sandbox
);

sandbox._rvPrevSeasonSlots = function(h){
  if(h!=='X') return [];
  return [{ day:'三', time:'16:30', cls:'C', teacher:'JM', students:[{name:'許小婷', empty:false, special:false}] }];
};

// ---- RVfollowupOpen/Render：準備一個假的DOM，找到正式生名單的許小婷這個位子 ----
var roster = sandbox._rvBuildFormalRoster();
var xuKey = roster.find(function(r){ return r.name === '許小婷'; }).key;

var elements = {};
// classList要能實際記住'open'有沒有被加/移除，才能驗證2026-12-31新增的
// 「送出追蹤紀錄後視窗直接關閉」行為（RVfollowupSubmit送出成功後會呼叫
// modal.classList.remove('open')）
function makeClassList(){
  var set = {};
  return {
    add: function(cls){ set[cls] = true; },
    remove: function(cls){ delete set[cls]; },
    contains: function(cls){ return !!set[cls]; }
  };
}
sandbox.document = {
  getElementById: function(id){ return elements[id]; },
  createElement: function(){
    var el = { style:{}, className:'', appendChild:function(){}, classList: makeClassList() };
    return el;
  },
  body: { appendChild: function(el){ elements['rv-followup-modal'] = el; } }
};
vm.runInContext(extractFn('RVfollowupOpen') + '\n' + extractFn('RVfollowupRender') + '\n' + extractFn('RVfollowupSubmit'), sandbox);

sandbox.RVfollowupOpen(xuKey);
assert(elements['rv-followup-modal'], 'RVfollowupOpen應該建立出rv-followup-modal這個視窗元素');
assert(elements['rv-followup-modal'].classList.contains('open'),
  'RVfollowupOpen應該把視窗標記成open（打開視窗）');
assert(elements['rv-followup-modal'].innerHTML.indexOf('追蹤紀錄：許小婷') >= 0,
  '視窗標題要顯示「追蹤紀錄：<姓名>」');
assert(elements['rv-followup-modal'].innerHTML.indexOf('尚無追蹤紀錄') >= 0,
  '第一次開啟、還沒有任何追蹤紀錄時應該顯示「尚無追蹤紀錄」');

// ---- 送出空白內容要擋下來，而且視窗不能被關掉（根本沒送出任何東西） ----
elements['rv-followup-note'] = { value: '   ' };
sandbox.RVfollowupSubmit();
assert(sandbox._lastAlert && sandbox._lastAlert.indexOf('請先填寫追蹤內容') >= 0,
  '送出空白追蹤內容應該跳出提醒，不能留下空白紀錄');
assert(sandbox._rvGetFollowupList('27S1', xuKey).length === 0,
  '空白內容不應該真的被存成一筆追蹤紀錄');
assert(elements['rv-followup-modal'].classList.contains('open'),
  '送出空白內容被擋下來時，視窗應該維持開啟，不能被誤關掉');

// ---- 2026-12-31新增：送出一筆真正的追蹤內容後，Kelvin反映視窗應該直接
// 關閉，不需要使用者再多按一次「關閉」 ----
elements['rv-followup-note'] = { value: '已傳Line訊息提醒，等待回覆' };
sandbox.RVfollowupSubmit();
var list1 = sandbox._rvGetFollowupList('27S1', xuKey);
assert(list1.length === 1, '送出一筆追蹤內容後應該查得到1筆紀錄');
assert(list1[0].note === '已傳Line訊息提醒，等待回覆', '追蹤紀錄要存到實際填寫的內容');
assert(list1[0].by === 'yoyo1128@lalasobaby.com', '追蹤紀錄要記錄操作帳號(_msalEmail)');
assert(!!list1[0].at, '追蹤紀錄要記錄時間');
assert(!elements['rv-followup-modal'].classList.contains('open'),
  '送出追蹤紀錄成功後，視窗應該直接關閉，不需要使用者再按「關閉」');

// ---- 同一個人再被追蹤第二次（模擬不同門市老師重新開啟視窗），歷程要完整
// 保留、新的排最上面；每次送出後一樣直接關閉視窗 ----
sandbox._msalEmail = 'kelvin1107@lalasobaby.com';
sandbox.RVfollowupOpen(xuKey);
assert(elements['rv-followup-modal'].classList.contains('open'),
  '重新開啟視窗要能再打開（上一次送出後關閉不代表之後都打不開）');
elements['rv-followup-note'] = { value: '已電話聯繫，家長說週末前回覆' };
sandbox.RVfollowupSubmit();
var list2 = sandbox._rvGetFollowupList('27S1', xuKey);
assert(list2.length === 2, '被追蹤第二次之後應該累積成2筆紀錄（追蹤歷程）');
assert(list2[0].by === 'yoyo1128@lalasobaby.com' && list2[1].by === 'kelvin1107@lalasobaby.com',
  '兩筆紀錄要分別記錄各自的操作帳號，不能互相覆蓋（_rvGetFollowupList依照存入順序回傳，最早的一筆在最前面）');
assert(!elements['rv-followup-modal'].classList.contains('open'),
  '第二次送出追蹤紀錄後，視窗一樣要直接關閉');

// ---- RVstuEditRender()：學員填表之後（已填），編輯填表資料視窗裡要能繼續
// 看到填表前留下的追蹤歷程 ----
vm.runInContext(
  extractFn('_rvEditSetPlan') + '\n' + extractFn('_rvEditSetFallback') + '\n' + extractFn('RVstuEditRender') + '\n' + extractFn('RVeditFollowupRender'),
  sandbox
);
// 「追蹤歷程（填表後）」現在是獨立容器(rv-edit-followup-postfill)，由
// RVeditFollowupRender()負責渲染——這個測試的DOM stub不會自動建立沒註冊過
// 的元素，要先手動註冊一個空殼，RVstuEditRender()結尾呼叫
// RVeditFollowupRender()時才找得到容器可以寫入內容
elements['rv-edit-followup-postfill'] = { innerHTML: '' };
sandbox.RV_EDIT_HALL_OPTS = ['西屯','北屯'];
sandbox.RV_EDIT_CLASS_OPTS = ['A','B','C','D','E','F'];
sandbox.RV_EDIT_DAY_OPTS = ['二','三','四','五','六'];
elements['rv-edit-modal'] = { innerHTML: '' };
sandbox.window._rvEditEntry = { name:'許小婷', plan:'same', hall:'西屯', wls:[], cur_cls:'幼兒C' };
sandbox.window._rvEditIsNew = false;
sandbox.window._rvEditRows = [];
// _rvEditOpenCommon平常會算好這兩個全域變數，這裡手動模擬「對應學員」已經
// 自動配對到許小婷在正式生名單裡的那個位子（跟RVstuEditOpen真正的流程一致）
sandbox.window._rvEditMatchCurLabel = '許小婷（西屯 C 週三 16:30 JM）';
sandbox.window._rvEditMatchLabelMap = {};
sandbox.window._rvEditMatchLabelMap['許小婷（西屯 C 週三 16:30 JM）'] = xuKey;
sandbox.window._rvEditMatchDlOpts = '';
sandbox.RVstuEditRender();
var editModalHtml = elements['rv-edit-modal'].innerHTML;
assert(editModalHtml.indexOf('追蹤歷程（填表前）') >= 0,
  '許小婷填表後，編輯填表資料視窗最下面應該顯示「追蹤歷程（填表前）」區塊（填表前的追蹤紀錄不能因為填表就不見）');
assert(editModalHtml.indexOf('已傳Line訊息提醒，等待回覆') >= 0 && editModalHtml.indexOf('已電話聯繫，家長說週末前回覆') >= 0,
  '編輯填表資料視窗裡的「填表前」區塊要包含填表前留下的兩筆紀錄：' + editModalHtml);
// 2026-12-30新增：「填表後」的編輯區塊(可以直接新增追蹤紀錄)要出現在同一
// 個視窗最下面，在「填表前」下方，不是另外開一個獨立視窗
assert(editModalHtml.indexOf('id="rv-edit-followup-postfill"') >= 0,
  '視窗最下面應該要有「填表後」的容器(rv-edit-followup-postfill)，取代原本獨立的追蹤紀錄視窗');
var postfillHtmlXu = elements['rv-edit-followup-postfill'].innerHTML;
assert(postfillHtmlXu.indexOf('追蹤歷程（填表後）') >= 0, '「填表後」容器要顯示自己的標題');
assert(postfillHtmlXu.indexOf('id="rv-edit-followup-note"') >= 0,
  '「填表後」容器要有輸入框，可以直接在這個視窗裡新增追蹤紀錄，不用再開別的視窗');

// ---- 沒有對應到正式生名單位子、或對應到的位子沒有追蹤紀錄時，不應該顯示
// 「追蹤歷程」這個區塊（避免每一筆編輯視窗都平白多出一個空的追蹤歷程框）----
sandbox.window._rvEditEntry = { name:'林大明', plan:'same', hall:'西屯', wls:[], cur_cls:'幼兒C' };
sandbox.window._rvEditMatchCurLabel = '';
sandbox.window._rvEditMatchLabelMap = {};
sandbox.RVstuEditRender();
var editModalHtmlNoMatch = elements['rv-edit-modal'].innerHTML;
assert(editModalHtmlNoMatch.indexOf('追蹤歷程') < 0,
  '沒有對應到正式生名單位子時，不應該出現「追蹤歷程」區塊：' + editModalHtmlNoMatch);


// ---- 2026-12-30新增：追蹤歷程要依照每筆紀錄自己的filled旗標分成「填表前」
// 跟「填表後」兩組各自顯示標題，不能像以前一樣不管是填表前還是填表後留
// 的紀錄，標題統一硬寫成「填表前」。重現Kelvin回報的情境：學員已經是
// 「原班續報」(已填)，門市老師在填表後又送出一筆"已訊息確認"的追蹤紀錄
// (filled:true)，這筆應該出現在「追蹤歷程（填表後）」底下，不能被標成
// 「填表前」----
(function(){
  // 清空追蹤紀錄，從頭建立一個「填表前有一筆、填表後有一筆」的情境
  sandbox._rvSetFollowups('27S1', {});
  sandbox._rvAddFollowup('27S1', xuKey, '已傳Line訊息提醒，尚未填表', false);
  sandbox._rvAddFollowup('27S1', xuKey, '已訊息確認續報方案', true);

  sandbox.window._rvEditEntry = { name:'許小婷', plan:'same', hall:'西屯', wls:[], cur_cls:'幼兒C' };
  sandbox.window._rvEditMatchCurLabel = '許小婷（西屯 C 週三 16:30 JM）';
  sandbox.window._rvEditMatchLabelMap = {};
  sandbox.window._rvEditMatchLabelMap['許小婷（西屯 C 週三 16:30 JM）'] = xuKey;
  sandbox.window._rvEditMatchDlOpts = '';
  sandbox.RVstuEditRender();
  var html = elements['rv-edit-modal'].innerHTML;
  var postfillHtml = elements['rv-edit-followup-postfill'].innerHTML;

  assert(html.indexOf('追蹤歷程（填表前）') >= 0,
    '有filled:false的紀錄時，應該要在編輯填表資料視窗裡顯示「追蹤歷程（填表前）」標題');
  assert(postfillHtml.indexOf('追蹤歷程（填表後）') >= 0,
    '有filled:true的紀錄時，「填表後」容器應該要顯示「追蹤歷程（填表後）」標題，這是Kelvin回報的bug：填表後留的追蹤紀錄不應該被標成「填表前」');

  assert(html.indexOf('已傳Line訊息提醒，尚未填表') >= 0,
    'filled:false的紀錄內容應該出現在主視窗的「填表前」區塊裡：' + html);
  assert(html.indexOf('已訊息確認續報方案') < 0,
    'filled:true的紀錄內容不應該跑到主視窗的「填表前」區塊裡，應該只在「填表後」容器裡：' + html);
  assert(postfillHtml.indexOf('已訊息確認續報方案') >= 0,
    'filled:true的紀錄內容應該出現在「填表後」容器裡：' + postfillHtml);
  assert(postfillHtml.indexOf('已傳Line訊息提醒，尚未填表') < 0,
    '「填表後」容器不應該把「填表前」的紀錄也顯示進來，兩組要分開：' + postfillHtml);

  // 只有填表後的紀錄時，主視窗不應該出現「填表前」這個空標題，但「填表後」
  // 容器還是要顯示（就算之後要新增第一筆也要看得到輸入框）
  sandbox._rvSetFollowups('27S1', {});
  sandbox._rvAddFollowup('27S1', xuKey, '已訊息確認續報方案（唯一一筆）', true);
  sandbox.RVstuEditRender();
  var html2 = elements['rv-edit-modal'].innerHTML;
  var postfillHtml2 = elements['rv-edit-followup-postfill'].innerHTML;
  assert(postfillHtml2.indexOf('追蹤歷程（填表後）') >= 0, '只有filled:true的紀錄時，「填表後」容器應該顯示「追蹤歷程（填表後）」');
  assert(html2.indexOf('追蹤歷程（填表前）') < 0, '只有filled:true的紀錄時，主視窗不應該多顯示一個空的「追蹤歷程（填表前）」標題：' + html2);

  // 只有填表前的紀錄時（維持原本行為），「填表後」容器還是要出現(可以新增
  // 第一筆填表後的追蹤紀錄)，只是歷程清單顯示「尚無追蹤紀錄」
  sandbox._rvSetFollowups('27S1', {});
  sandbox._rvAddFollowup('27S1', xuKey, '已傳Line訊息提醒（唯一一筆）', false);
  sandbox.RVstuEditRender();
  var html3 = elements['rv-edit-modal'].innerHTML;
  var postfillHtml3 = elements['rv-edit-followup-postfill'].innerHTML;
  assert(html3.indexOf('追蹤歷程（填表前）') >= 0, '只有filled:false的紀錄時，主視窗應該顯示「追蹤歷程（填表前）」');
  assert(postfillHtml3.indexOf('尚無追蹤紀錄') >= 0, '只有filled:false的紀錄時，「填表後」容器應該顯示「尚無追蹤紀錄」（還沒有填表後的紀錄，但還是能新增）');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
