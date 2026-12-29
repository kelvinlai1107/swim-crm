// Round BC：
// 1) 劃位試排候補卡片新增「備註」自由文字欄位（跟方案/後備方案無關，一律
//    顯示/可編輯），要能一路從編輯填表資料modal存進RV_RAW，再顯示在候補
//    名單卡片跟橘底(switchin)卡片兩邊的滑鼠提示框裡
// 2) 候補生被拖進正式生座位(橘底)後，滑鼠移上去的彈窗要能看到原班資訊
//    （之前只有手動搬動原班續報學員才看得到，真的從候補名單換進來的反而
//    看不到）
// 3) 橘底的候補生卡片要能直接點擊開啟編輯填表資料視窗，不用切去續報表單
//    填寫分頁；沒有填表紀錄的（純原班續報)不應該加這個點擊事件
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

function extractLine(varName) {
  const re = new RegExp('var ' + varName + ' = [^;]*;');
  const m = re.exec(html);
  if (!m) throw new Error('line not found: var ' + varName);
  return m[0];
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

const vm = require('vm');
const sandbox = {};
sandbox.window = sandbox;
const store = {};
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; }
};
sandbox._curSeason = '27S1';
sandbox._TRIAL_LETTER_LABEL = {A:'親子A',B:'親子B',C:'幼兒C',D:'幼兒D',E:'兒童E',F:'兒童F'};
sandbox._rvPrevSeasonSlots = function(h){
  if(h!=='X') return [];
  return [{ day:'三', time:'16:30', cls:'C', teacher:'JM', students:[{name:'許小婷', empty:false, special:false}] }];
};
vm.createContext(sandbox);
vm.runInContext(
  extractFn('_rvBuildFormalRoster') + '\n' +
  extractFn('_rvClassLetters') + '\n' +
  extractFn('_rvMatchRoster') + '\n' +
  extractFn('_trialDedupedByName') + '\n' +
  extractFn('RVbuildWL') + '\n' +
  extractFn('_rvStuMatchKey') + '\n' +
  extractFn('_rvGetStuMatch') + '\n' +
  extractFn('_rvSetStuMatch'),
  sandbox
);

sandbox.RV_RAW = [
  { name:'許小婷', hall:'西屯', plan:'change', fallback:'', cur_cls:'西屯幼兒C',
    change_reason:'能力升級要換班', note:'家長溝通：確認過可以接受新時段',
    submit:'2026-12-20 09:00:00', wls:[{hall:'西屯', class:'幼兒D', slots:[{rank:1, slot:'週三 16:30'}]}] }
];
sandbox.RV_CHOICES = {};
sandbox.RVbuildWL();

var wl = sandbox.RV_WL['西屯幼兒D'];
assert(Array.isArray(wl) && wl.length === 1, '應該產生1筆候補名單資料');
assert(wl[0].note === '家長溝通：確認過可以接受新時段', 'RVbuildWL()產生的候補資料要帶出note：' + JSON.stringify(wl[0].note));

// ---- buildPerson()：候補卡片要有data-note屬性 ----
vm.runInContext(extractFn('_rvSpecialBadge'), sandbox);
vm.runInContext(extractFn('buildPerson'), sandbox);
var personHtml = sandbox.buildPerson({
  name:'許小婷', home:'西屯', hall_label:'西屯', cls_label:'幼兒D', slot_rank:1,
  submit:'2026-12-20 09:00:00', slots_all:[{rank:1, slot:'週三 16:30'}], fallback:'',
  cur_cls:'', cur_slot:'', note:'家長溝通：確認過可以接受新時段'
}, 0, true, true);
assert(personHtml.indexOf("data-note='家長溝通：確認過可以接受新時段'") >= 0,
  'buildPerson()產生的卡片要有data-note屬性：' + personHtml);

// ---- attachTrialTooltips()：候補卡片彈窗要顯示備註 ----
vm.runInContext(extractFn('_rvShortReason'), sandbox);
vm.runInContext(extractFn('attachTrialTooltips'), sandbox);
sandbox.window.innerWidth = 1200; sandbox.window.innerHeight = 800;
var tipEl = { style:{}, innerHTML:'' };
var elements = { 'rv-trial-tip': tipEl };
sandbox.document = {
  getElementById: function(id){ return elements[id]; },
  createElement: function(){ return { style:{}, id:'', dataset:{} }; },
  body: { appendChild: function(){} }
};
function makeFakeEl(dataset) {
  var handlers = {};
  return {
    dataset: dataset,
    addEventListener: function(evt, fn){ handlers[evt]=fn; },
    _fire: function(evt){ handlers[evt](); },
    getBoundingClientRect: function(){ return { right:100, left:50, top:100 }; }
  };
}
var cardEl = makeFakeEl({
  name:'許小婷', home:'西屯', cls:'幼兒D', slotrank:'1',
  submit:'2026-12-20 09:00:00', allslots:'志1.週三 16:30', fallback:'',
  curcls:'', curclsmatched:'', curslot:'', reason:'能力升級要換班', restreason:'',
  note:'家長溝通：確認過可以接受新時段'
});
elements['rv-trial-body'] = { querySelectorAll: function(){ return [cardEl]; } };
sandbox.attachTrialTooltips();
cardEl._fire('mouseenter');
assert(tipEl.innerHTML.indexOf('備註：家長溝通：確認過可以接受新時段') >= 0,
  '候補卡片彈窗要顯示備註，實際內容：' + tipEl.innerHTML);

// ---- attachTrialSeatTooltips()：候補生拖進正式生座位(橘底)後，彈窗要能
// 看到原班資訊，就算沒有movedfrom(真的從候補名單換進來的，不是手動搬原
// 班續報學員) ----
sandbox._rvGetStuMatch = function(){ return {}; };
vm.runInContext(extractFn('attachTrialSeatTooltips'), sandbox);
var seatEl = makeFakeEl({ name:'許小婷', movedfrom:'' });
elements['rv-trial-body'] = { querySelectorAll: function(){ return [seatEl]; } };
var dedupedByName = sandbox._trialDedupedByName();
sandbox.attachTrialSeatTooltips(dedupedByName);
tipEl.innerHTML = '';
seatEl._fire('mouseenter');
var seatOut = tipEl.innerHTML;
assert(seatOut.indexOf('原班：幼兒C') >= 0,
  '橘底彈窗就算沒有movedfrom，也要顯示真正從候補名單換進來的換班生的原班資訊，實際內容：' + seatOut);
assert(seatOut.indexOf('備註：家長溝通：確認過可以接受新時段') >= 0,
  '橘底彈窗也要顯示備註，實際內容：' + seatOut);

// ---- slotCell內的switchin卡片點擊事件：有填表紀錄的才加onclick=RVstuEditOpen ----
(function(){
  var clickLine1 = extractLine('_switchinResolved');
  var clickLine2 = extractLine('_switchinClickAttr');
  var fnWith = new Function('dedupedByName', 'r', clickLine1 + '\n' + clickLine2 + '\nreturn _switchinClickAttr;');
  var withRecord = fnWith({ '許小婷': { submit:'2026-12-20 09:00:00' } }, { name:'許小婷' });
  assert(withRecord.indexOf("onclick=\"RVstuEditOpen('許小婷','2026-12-20 09:00:00')\"") >= 0,
    '有填表紀錄的候補生，橘底卡片要有onclick可以直接開編輯視窗：' + withRecord);

  var withoutRecord = fnWith({}, { name:'林大明' });
  assert(withoutRecord === '', '純原班續報(沒有填表紀錄)的學員，橘底卡片不應該加onclick：' + JSON.stringify(withoutRecord));
})();

// ---- RVstuEditRender()：備註欄位要一律顯示(不管plan是什麼)，且要帶出目前值 ----
(function(){
  var modalEl = { innerHTML: '' };
  elements['rv-edit-modal'] = modalEl;
  vm.runInContext(
    extractFn('_rvEditSetPlan') + '\n' + extractFn('_rvEditSetFallback'),
    sandbox
  );
  vm.runInContext(extractFn('RVstuEditRender'), sandbox);
  sandbox.RV_EDIT_HALL_OPTS = ['西屯','北屯'];
  sandbox.RV_EDIT_CLASS_OPTS = ['A','B','C','D','E','F'];
  sandbox.RV_EDIT_DAY_OPTS = ['二','三','四','五','六'];
  sandbox.window._rvEditEntry = { name:'許小婷', plan:'same', hall:'西屯', wls:[], note:'既有備註內容' };
  sandbox.window._rvEditRows = [];
  sandbox.window._rvEditMatchCurLabel = '';
  sandbox.window._rvEditMatchDlOpts = '';
  sandbox.RVstuEditRender();
  assert(modalEl.innerHTML.indexOf('id="rv-edit-note"') >= 0, '編輯填表資料視窗要有備註欄位(rv-edit-note)');
  assert(modalEl.innerHTML.indexOf('>既有備註內容<') >= 0, '備註欄位要帶出既有的備註內容：' + modalEl.innerHTML);
})();

// ---- RVstuEditSave()：要把備註欄位存回e.note ----
(function(){
  vm.runInContext(extractFn('RVstuEditSave'), sandbox);
  var fieldStore = {
    'rv-edit-fb': { value:'' },
    'rv-edit-special': { value:'' },
    'rv-edit-note': { value:'新的備註文字' },
    'rv-edit-proxy': { checked:false },
    'rv-edit-match-inp': { value:'' },
    'rv-edit-rest-reason': null,
    'rv-edit-reason': null,
    'rv-trial-tip': tipEl,
    'rv-edit-modal': { classList:{ remove:function(){} } }
  };
  sandbox.document.getElementById = function(id){ return (id in fieldStore) ? fieldStore[id] : elements[id]; };
  sandbox.RV_RAW = [{ name:'許小婷', hall:'西屯', plan:'same', fallback:'', cur_cls:'C', change_reason:'', rest_reason:'', special_note:'', note:'舊備註', submit:'2026-12-20 09:00:00', wls:[] }];
  sandbox.window._rvEditEntry = sandbox.RV_RAW[0];
  sandbox.window._rvEditIsNew = false;
  sandbox.window._rvEditRows = [];
  sandbox._rvSaveRaw = function(){};
  sandbox.RVrebuildDups = function(){};
  sandbox.RVstuRender = function(){};
  sandbox.RVstuMatchRender = undefined;
  sandbox.RVrender = undefined;
  sandbox.RVrenderDups = undefined;
  sandbox.RVformFillRender = undefined;
  sandbox.RVtrialRender = undefined;
  sandbox.RVstuEditSave();
  assert(sandbox.RV_RAW[0].note === '新的備註文字', 'RVstuEditSave()要把備註欄位的值存回RV_RAW紀錄的note欄位：' + JSON.stringify(sandbox.RV_RAW[0].note));
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
