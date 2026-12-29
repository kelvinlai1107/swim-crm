// Round AZ：Kelvin反映27S1劃位試排候補卡片彈窗裡「原班」資訊顯示錯誤——
// 鄭奕原班明明是幼兒C（週三16:30 JM），彈窗卻顯示成幼兒D。原因是候補卡片
// 的cls_label其實是「這張候補卡片的目標班別」（能力升級/年紀超過升班這類
// 候補，目標班別本來就會跟原班不一樣），彈窗第三行誤用cls_label當原班
// 顯示。這份測試驗證兩層修法：
// (1) RVbuildWL()：候補名單資料要帶出cur_cls_matched（對照正式生名單比對
//     到的精準原班代號），不能只有cls_label
// (2) attachTrialTooltips()：第三行要優先顯示cur_cls_matched，不是cls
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

// 鄭奕上一季(26S3)實際坐在西屯 幼兒C 週三16:30 JM老師的班，這一季填候補
// 想升到幼兒D（能力升級/年紀超過），所以他的候補卡片會出現在"西屯幼兒D"
// 這個候補清單裡，cls_label是"幼兒D"——但他的原班是幼兒C，不是幼兒D
sandbox._rvPrevSeasonSlots = function (h) {
  if (h !== 'X') return [];
  return [
    { day: '三', time: '16:30', cls: 'C', teacher: 'JM', students: [{ name: '鄭奕' }] }
  ];
};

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

// 問卷自己填的cur_cls文字(西屯幼兒C/D，家長不確定寫法)——這個欄位本來就
// 可能模糊，不該拿來顯示
sandbox.RV_RAW = [
  { name:'鄭奕', hall:'西屯', plan:'change', fallback:'', cur_cls:'西屯幼兒C/D', change_reason:'能力升級要換班',
    submit:'2026-12-26 13:02:00', wls:[{hall:'西屯', class:'幼兒D', slots:[{rank:2, slot:'週六 11:20'}]}] }
];
sandbox.RV_CHOICES = {};
sandbox.RVbuildWL();

var wl = sandbox.RV_WL['西屯幼兒D'];
assert(Array.isArray(wl) && wl.length === 1, '應該產生1筆"西屯幼兒D"候補名單資料');
var item = wl[0];
assert(item.cur_cls_matched === '幼兒C', '鄭奕的cur_cls_matched應該是比對到的精準原班「幼兒C」，不是候補目標班別「幼兒D」，實際值："' + item.cur_cls_matched + '"');
assert(item.cur_slot.indexOf('JM') >= 0 && item.cur_slot.indexOf('週三') >= 0 && item.cur_slot.indexOf('16:30') >= 0,
  'cur_slot要是原班的實際上課時段(週三 16:30 JM)，實際值："' + item.cur_slot + '"');

// ---- attachTrialTooltips()：候補卡片彈窗第三行要顯示cur_cls_matched
// （幼兒C），不能顯示cls_label（幼兒D，候補目標班別）----
vmRunTip(extractFn('_rvShortReason'));
vmRunTip(extractFn('attachTrialTooltips'));
function vmRunTip(code) { vm.runInContext(code, sandbox); }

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
  name:'鄭奕', home:'西屯', cls:item.cls_label || '幼兒D', slotrank:'2',
  submit:'2026-12-26 13:02:00', allslots:'志2.週六 11:20', fallback:'',
  curcls:'西屯幼兒C/D', curclsmatched:item.cur_cls_matched, curslot:item.cur_slot,
  reason:'能力升級要換班'
});
elements['rv-trial-body'] = { querySelectorAll: function(){ return [cardEl]; } };
sandbox.attachTrialTooltips();
cardEl._fire('mouseenter');
var out = tipEl.innerHTML;
assert(out.indexOf('幼兒C（週三 16:30 JM）') >= 0, '彈窗第三行要顯示「幼兒C（週三 16:30 JM）」這個精準原班資訊，實際內容：' + out);
assert(out.indexOf('幼兒D（') < 0, '彈窗第三行不應該把候補目標班別「幼兒D」當成原班顯示');

// ---- 完全沒比對到正式生名單時(curclsmatched為空字串)，退回用cls當備援，
// 至少還有東西可以看，不要整行消失 ----
var cardElNoMatch = makeFakeEl({
  name:'查無此人', home:'西屯', cls:'親子A', slotrank:'1',
  submit:'2026-12-03 09:00:00', allslots:'志1.週四 18:00', fallback:'',
  curcls:'', curclsmatched:'', curslot:'', reason:''
});
elements['rv-trial-body'] = { querySelectorAll: function(){ return [cardElNoMatch]; } };
sandbox.attachTrialTooltips();
tipEl.innerHTML = '';
cardElNoMatch._fire('mouseenter');
var out2 = tipEl.innerHTML;
assert(out2.indexOf('親子A') >= 0, '完全沒比對到正式生名單時，退回用候補目標班別(cls)當備援顯示');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
