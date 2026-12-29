// Round BB：劃位試排候補卡片彈窗裡「後備：請老師幫忙」後面，Kelvin要求
// 用括號把補充說明（rest_reason，跟編輯填表資料modal「給老師的話」共用
// 同一個欄位）一起顯示出來，例如「後備：請老師幫忙（再麻煩告訴我，我再
// 喬時間，謝謝）」。這份測試驗證rest_reason一路從RVbuildWL()帶到候補
// 卡片的data-restreason屬性，再到attachTrialTooltips()的顯示邏輯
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
const store = {};
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; }
};
sandbox._curSeason = '27S1';
sandbox._TRIAL_LETTER_LABEL = {A:'親子A',B:'親子B',C:'幼兒C',D:'幼兒D',E:'兒童E',F:'兒童F'};
sandbox._rvPrevSeasonSlots = function(){ return []; }; // 這裡不需要真的比對到正式生名單

const vm = require('vm');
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
  { name:'張可睿', hall:'西屯', plan:'change', fallback:'請老師幫忙', cur_cls:'西屯親子A',
    change_reason:'單純原本時間無法安排', rest_reason:'媽媽週四放假',
    submit:'2026-12-11 09:00:00', wls:[{hall:'西屯', class:'親子A', slots:[{rank:1, slot:'週四 10:30'}]}] }
];
sandbox.RV_CHOICES = {};
sandbox.RVbuildWL();

var wl = sandbox.RV_WL['西屯親子A'];
assert(Array.isArray(wl) && wl.length === 1, '應該產生1筆候補名單資料');
assert(wl[0].rest_reason === '媽媽週四放假', 'RVbuildWL()產生的候補資料要帶出rest_reason：' + JSON.stringify(wl[0].rest_reason));

// ---- buildPerson()：候補卡片要有data-restreason屬性 ----
vm.runInContext(extractFn('buildPerson'), sandbox);
var personHtml = sandbox.buildPerson({
  name:'張可睿', home:'西屯', hall_label:'西屯', cls_label:'親子A', slot_rank:1,
  submit:'2026-12-11 09:00:00', slots_all:[{rank:1, slot:'週四 10:30'}], fallback:'請老師幫忙',
  cur_cls:'', cur_slot:'', rest_reason:'媽媽週四放假'
}, 0, true, true);
assert(personHtml.indexOf("data-restreason='媽媽週四放假'") >= 0, 'buildPerson()產生的卡片要有data-restreason屬性：' + personHtml);

// ---- attachTrialTooltips()：「後備：請老師幫忙」後面要用括號接補充說明 ----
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
  name:'張可睿', home:'西屯', cls:'親子A', slotrank:'1',
  submit:'2026-12-11 09:00:00', allslots:'志1.週四 10:30', fallback:'請老師幫忙',
  curcls:'', curclsmatched:'', curslot:'', reason:'單純原本時間無法安排', restreason:'媽媽週四放假'
});
elements['rv-trial-body'] = { querySelectorAll: function(){ return [cardEl]; } };
sandbox.attachTrialTooltips();
cardEl._fire('mouseenter');
var out = tipEl.innerHTML;
assert(out.indexOf('後備：請老師幫忙（媽媽週四放假）') >= 0, '「後備：請老師幫忙」後面要用括號顯示補充說明，實際內容：' + out);

// ---- 後備方案不是「請老師幫忙」時，就算rest_reason剛好有值，也不應該
// 顯示括號補充說明（避免不續報原因之類的資料被誤用在這裡）----
var cardEl2 = makeFakeEl({
  name:'林小美', home:'北屯', cls:'幼兒C', slotrank:'1',
  submit:'2026-12-01 10:00:00', allslots:'志1.週三 16:20', fallback:'回到原時段',
  curcls:'', curclsmatched:'', curslot:'', reason:'', restreason:'這段文字不應該出現'
});
elements['rv-trial-body'] = { querySelectorAll: function(){ return [cardEl2]; } };
sandbox.attachTrialTooltips();
tipEl.innerHTML = '';
cardEl2._fire('mouseenter');
var out2 = tipEl.innerHTML;
assert(out2.indexOf('後備：回到原時段') >= 0, '應該正常顯示「後備：回到原時段」');
assert(out2.indexOf('這段文字不應該出現') < 0, '後備方案不是請老師幫忙時，不應該顯示括號補充說明');

// ---- 後備方案是「請老師幫忙」但沒有補充說明時，不應該顯示空括號 ----
var cardEl3 = makeFakeEl({
  name:'王小明', home:'西屯', cls:'兒童E', slotrank:'1',
  submit:'2026-12-02 10:00:00', allslots:'志1.週二 18:00', fallback:'請老師幫忙',
  curcls:'', curclsmatched:'', curslot:'', reason:'', restreason:''
});
elements['rv-trial-body'] = { querySelectorAll: function(){ return [cardEl3]; } };
sandbox.attachTrialTooltips();
tipEl.innerHTML = '';
cardEl3._fire('mouseenter');
var out3 = tipEl.innerHTML;
assert(out3.indexOf('後備：請老師幫忙') >= 0, '應該正常顯示「後備：請老師幫忙」');
assert(out3.indexOf('請老師幫忙（') < 0, '沒有補充說明時不應該出現空括號');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
