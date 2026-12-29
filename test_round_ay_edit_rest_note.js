// Round AY：候補換班生後備方案選「請老師幫忙」時，Excel裡還有一段給老師
// 的補充說明（rest_reason欄位），過去編輯填表資料的modal只在
// plan==='rest'（不續報）才顯示這欄，而且存檔時只要plan不是'rest'就會
// 整個清空e.rest_reason——造成候補換班生這筆資料只要被打開編輯過一次、
// 按下儲存，原本從Excel匯入進來的「給老師的話」內容就會被默默洗掉。
// 這份測試驗證：(1) fallback==='請老師幫忙'時modal要顯示這個欄位
// （標籤改叫「給老師的話」，跟plan==='rest'時的「不續報原因」分開）
// (2) 存檔時不管plan是什麼，只要畫面上有這個欄位就要存它的值，沒畫出來
// 就要維持原值，不能清空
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

const sandbox = {};
sandbox.window = sandbox;
function vmRun(code) {
  const vm = require('vm');
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
}

sandbox.RV_EDIT_HALL_OPTS = ['西屯','北屯'];
sandbox.RV_EDIT_CLASS_OPTS = ['親子A','親子B','幼兒C','幼兒D','兒童E','兒童F'];
sandbox.RV_EDIT_DAY_OPTS = ['二','三','四','五','六'];
sandbox.RV_MATCH_NONE_LABEL = '查無此人';
sandbox._rvMatchRoster = function(){ return { roster: [], matchedByName: {} }; };
sandbox._rvGetStuMatch = function(){ return {}; };
sandbox._rvSetStuMatch = function(){};

// ---- document mock：rv-edit-modal是真的容器，存了目前的innerHTML；其他
// id則只在目前這份innerHTML裡「真的有出現該id」時，getElementById才回傳
// 一個可讀寫value的stub，否則回傳null（模擬真實DOM：沒畫出來的欄位本來
// 就取不到元素）----
var modalEl = { innerHTML:'', classList:{ add:function(){}, remove:function(){} } };
var valueStore = {}; // id -> 目前使用者在欄位裡打的值（跨render保留，模擬使用者打字）
sandbox.document = {
  getElementById: function(id){
    if(id === 'rv-edit-modal') return modalEl;
    var marker = 'id="'+id+'"' ;
    if(modalEl.innerHTML.indexOf(marker) < 0) return null;
    if(!valueStore[id]) valueStore[id] = { value:'', checked:false };
    return valueStore[id];
  },
  createElement: function(){ return { style:{}, dataset:{} }; },
  body: { appendChild: function(){} }
};

vmRun(extractFn('_rvShortReason'));
vmRun(extractFn('RVstuEditRender'));
vmRun(extractFn('_rvEditSetPlan'));
vmRun(extractFn('_rvEditSetFallback'));
vmRun(extractFn('RVstuEditSave'));
['_rvSaveRaw','RVrebuildDups','RVbuildWL','RVstuRender','RVstuMatchRender','RVrender','RVrenderDups','RVformFillRender','RVtrialRender'].forEach(function(fn){ sandbox[fn]=function(){}; });

function openEntry(e){
  valueStore = {};
  sandbox.window._rvEditEntry = e;
  sandbox.window._rvEditIsNew = false;
  sandbox.window._rvEditRows = [];
  sandbox.RVstuEditRender();
}
function setVal(id, v){ sandbox.document.getElementById(id); valueStore[id] = valueStore[id] || {}; valueStore[id].value = v; }

// ---- Case 1：候補換班生(plan='change')，fallback='請老師幫忙'，Excel
// 已經帶進來的 rest_reason（給老師的話）要顯示在modal裡，標籤是「給老師
// 的話」不是「不續報原因」 ----
var e1 = { name:'楊芊柔', hall:'西屯', plan:'change', submit:'2026-12-26 13:00',
  fallback:'請老師幫忙', cur_cls:'親子A/B', change_reason:'能力升級要換班',
  rest_reason:'看看還有剩下什麼時段再通知', special_note:'', wls:[] };
openEntry(e1);
assert(modalEl.innerHTML.indexOf('給老師的話') >= 0, 'fallback=請老師幫忙時應該顯示「給老師的話」欄位標籤');
assert(modalEl.innerHTML.indexOf('不續報原因') < 0, '候補換班生(非不續報)不應該顯示「不續報原因」這個標籤');
assert(modalEl.innerHTML.indexOf('看看還有剩下什麼時段再通知') >= 0, '既有的rest_reason內容要顯示在textarea裡');

// ---- Case 2：存檔時，就算plan是'change'，只要「給老師的話」欄位有畫出來，
// 使用者沒改內容的話存檔後rest_reason也不應該被清空 ----
setVal('rv-edit-rest-reason', '看看還有剩下什麼時段再通知');
setVal('rv-edit-fb', '請老師幫忙');
setVal('rv-edit-reason', '能力升級要換班');
sandbox.RVstuEditSave();
assert(e1.rest_reason === '看看還有剩下什麼時段再通知', '存檔後rest_reason不應該被清空，應該要是：' + e1.rest_reason);
assert(e1.fallback === '請老師幫忙', '存檔後fallback應該維持請老師幫忙');

// ---- Case 3：候補換班生、後備方案不是「請老師幫忙」（例如回到原時段）時，
// 不應該顯示「給老師的話」欄位，也不應該有殘留的rest_reason資料被顯示 ----
var e2 = { name:'林小美', hall:'北屯', plan:'change', submit:'2026-12-01 10:00:00',
  fallback:'回到原時段', cur_cls:'', change_reason:'', rest_reason:'', special_note:'', wls:[] };
openEntry(e2);
assert(modalEl.innerHTML.indexOf('給老師的話') < 0, 'fallback=回到原時段時不應該顯示「給老師的話」欄位');
assert(modalEl.innerHTML.indexOf('不續報原因') < 0, 'plan=change時不應該顯示「不續報原因」欄位');

// ---- Case 4：這種情況存檔，欄位沒畫出來，rest_reason本來就是空的，存檔
// 後仍應該是空字串（不會憑空冒出東西，也不會報錯）----
setVal('rv-edit-fb', '回到原時段');
sandbox.RVstuEditSave();
assert(e2.rest_reason === '', '欄位沒顯示、原本就沒有內容時，存檔後rest_reason應該維持空字串');

// ---- Case 5：不續報(plan='rest')情境要維持原本行為，標籤仍是「不續報原因」----
var e3 = { name:'黃小弟', hall:'西屯', plan:'rest', submit:'2026-12-02 09:00:00',
  fallback:'', cur_cls:'', change_reason:'', rest_reason:'這季要搬家', special_note:'', wls:[] };
openEntry(e3);
assert(modalEl.innerHTML.indexOf('不續報原因') >= 0, 'plan=rest時應該顯示「不續報原因」標籤');
assert(modalEl.innerHTML.indexOf('這季要搬家') >= 0, '既有的不續報原因內容要顯示出來');

// ---- Case 6：_rvEditSetFallback()：使用者在編輯中把後備方案從其他選項
// 改成「請老師幫忙」，應該要即時重繪讓「給老師的話」欄位馬上出現 ----
var e4 = { name:'蔡小華', hall:'西屯', plan:'change', submit:'2026-12-03 09:00:00',
  fallback:'回到原時段', cur_cls:'', change_reason:'', rest_reason:'', special_note:'', wls:[] };
openEntry(e4);
assert(modalEl.innerHTML.indexOf('給老師的話') < 0, '改之前不應該顯示「給老師的話」欄位');
sandbox._rvEditSetFallback('請老師幫忙');
assert(modalEl.innerHTML.indexOf('給老師的話') >= 0, '把後備方案改成「請老師幫忙」後應該即時出現「給老師的話」欄位');
assert(e4.fallback === '請老師幫忙', '_rvEditSetFallback應該要更新entry的fallback值');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
