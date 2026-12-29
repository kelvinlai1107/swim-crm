// Round AH：劃位試排的候補卡片彈窗（以及候補被移除後小灰字姓名的腳註彈窗）
// 要顯示換班原因；buildPerson() 產生的 data-reason 屬性要正確跳脫單引號
// （換班原因是自由文字，英文「It's...」這種說法很容易帶單引號）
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
vmRun(extractFn('buildPerson'));

function vmRun(code) {
  const vm = require('vm');
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
}

// ---- buildPerson()：data-reason 要正確輸出、單引號要跳脫 ----
var personNoReason = sandbox.buildPerson({
  name: '王小明', home: '西屯', hall_label: '西屯', cls_label: '親子A', slot_rank: 1,
  submit: '2026-12-01 10:00:00', slots_all: [{rank:1, slot:'週二 09:30'}], fallback: '', cur_cls: '', cur_slot: ''
}, 0, true, false);
assert(personNoReason.indexOf("data-reason=''") >= 0, '沒有換班原因時 data-reason 應該是空字串');

var personWithReason = sandbox.buildPerson({
  name: '陳小華', home: '北屯', hall_label: '北屯', cls_label: '幼兒C', slot_rank: 2,
  submit: '2026-12-02 11:00:00', slots_all: [{rank:1, slot:'週三 16:20'}], fallback: '', cur_cls: '', cur_slot: '',
  change_reason: "其他 else-It's too far from home"
}, 1, true, false);
assert(personWithReason.indexOf("data-reason='其他 else-It&#39;s too far from home'") >= 0,
  '換班原因裡的單引號要跳脫成 &#39;，否則會把 HTML 屬性截斷：' + personWithReason.match(/data-reason='[^>]*/)[0]);

// ---- buildPerson()：候補欄位(compact模式)要顯示完整姓名，不能再裁切成
// 只剩姓氏一個字 ----
var personCompactFullName = sandbox.buildPerson({
  name: '歐陽小芬', home: '西屯', hall_label: '西屯', cls_label: '幼兒C', slot_rank: 1,
  submit: '2026-12-03 09:00:00', slots_all: [{rank:1, slot:'週四 16:00'}], fallback: '', cur_cls: '', cur_slot: ''
}, 0, true, true);
assert(personCompactFullName.indexOf('>歐陽小芬<') >= 0,
  'compact模式(劃位試排候補欄位)也要顯示完整姓名「歐陽小芬」，不能裁切成只剩「歐」一個字');
assert(personCompactFullName.indexOf('>歐<') < 0,
  'compact模式不應該再把姓名裁切成只有一個字');

// 候補欄位加寬到能放下完整姓名，不能維持原本只給一個字用的窄欄寬
// 2026-12-29再次調整(112->152->118)：152px加寬過頭後，Kelvin反映候補卡片
// 內容後面留白太多，改收斂到118px，比原本112px寬鬆一些但不像152px那麼空
assert(html.indexOf('WLCW=118') >= 0,
  '劃位試排候補欄位(WLCW)要收斂到118px，不能維持過寬留白的152px');

// ---- attachTrialTooltips()：hover 時彈窗要顯示換班原因 ----
sandbox.document = {
  getElementById: function(id){ return sandbox._els[id]; },
  createElement: function(){ return { style:{}, id:'', dataset:{} }; },
  body: { appendChild: function(){} }
};
sandbox._els = { 'rv-trial-body': { querySelectorAll: function(sel){ return sandbox._people; } } };
sandbox.window.innerWidth = 1200; sandbox.window.innerHeight = 800;

function makeFakeEl(dataset, cls) {
  var handlers = {};
  return {
    dataset: dataset,
    _cls: cls || '',
    addEventListener: function(evt, fn){ handlers[evt]=fn; },
    _fire: function(evt){ handlers[evt](); },
    getBoundingClientRect: function(){ return { right:100, left:50, top:100 }; }
  };
}
// attachTrialFootnoteTooltips() 現在一次呼叫裡會分別 querySelectorAll('.trial-fn-change')
// 跟 querySelectorAll('.trial-fn-rest') 兩次，mock 要照 class 名稱篩選回傳對應的元素，
// 不然兩種元素會混在一起、同一個假元素被掛上兩個 mouseenter handler 互相蓋掉
function makeQSAMock(elsArray) {
  return { querySelectorAll: function(sel){
    var cls = (sel||'').replace('.', '');
    return elsArray.filter(function(e){ return e._cls === cls; });
  } };
}
var personEl = makeFakeEl({ name:'陳小華', home:'北屯', cls:'幼兒C', slotrank:'2', submit:'2026-12-02 11:00', allslots:'志1.週三 16:20', fallback:'', curcls:'', curslot:'', reason:"單純原本時間無法安排 It's simply because..." });
sandbox._people = [personEl];
var tipEl = { style:{}, innerHTML:'' };
sandbox._els['rv-trial-tip'] = tipEl;

vmRun(extractFn('_rvShortReason'));
vmRun(extractFn('attachTrialTooltips'));
sandbox.attachTrialTooltips();
personEl._fire('mouseenter');
assert(tipEl.innerHTML.indexOf('換班原因') >= 0, '候補卡片彈窗應該出現「換班原因」這個標籤');
// 2026-12-29起：換班原因改成只顯示簡短的中文版本（_rvShortReason），
// 不再顯示完整的中英文對照原文，避免彈窗太佔空間
assert(tipEl.innerHTML.indexOf('原時間無法') >= 0, '彈窗內容應該顯示簡短版的換班原因（原時間無法），不是完整中英文原文');
assert(tipEl.innerHTML.indexOf("It's simply because") < 0, '不應該再顯示完整的英文原文');

var personElNoReason = makeFakeEl({ name:'林小美', home:'西屯', cls:'兒童E', slotrank:'1', submit:'2026-12-03 09:00', allslots:'志1.週四 18:00', fallback:'', curcls:'', curslot:'', reason:'' });
sandbox._people = [personElNoReason];
sandbox.attachTrialTooltips();
tipEl.innerHTML='';
personElNoReason._fire('mouseenter');
assert(tipEl.innerHTML.indexOf('換班原因') < 0, '原班續報（沒有換班原因）的人不應該出現「換班原因」這一行');

// ---- attachTrialFootnoteTooltips()：腳註彈窗也要顯示換班原因 ----
sandbox._els['rv-trial-fn-tip'] = { style:{}, innerHTML:'' };
var fnEl = makeFakeEl({ fnName: '張宇皞' }, 'trial-fn-change');
sandbox._els['rv-trial-body'] = makeQSAMock([fnEl]);
var dedupedByName = { '張宇皞': { wls: [{hall:'北屯', class:'親子A', slots:[{rank:1, slot:'週六 11:20'}]}], change_reason: '年紀超過需要升班 The student needs to move up...' } };

vmRun(extractFn('attachTrialFootnoteTooltips'));
sandbox.attachTrialFootnoteTooltips(dedupedByName);
fnEl._fire('mouseenter');
var fnTipHtml = sandbox._els['rv-trial-fn-tip'].innerHTML;
assert(fnTipHtml.indexOf('換班原因') >= 0, '腳註彈窗也應該出現「換班原因」');
assert(fnTipHtml.indexOf('年紀超過') >= 0 && fnTipHtml.indexOf('年紀超過需要升班') < 0,
  '腳註彈窗內容應該顯示簡短版的換班原因（年紀超過），不是完整原文（年紀超過需要升班）');

// ---- Round AM：特殊需求跟換班原因走同一套彈窗，也要顯示出來 ----
var personWithSpecial = sandbox.buildPerson({
  name: '吳小弟', home: '西屯', hall_label: '西屯', cls_label: '兒童F', slot_rank: 1,
  submit: '2026-12-05 09:00:00', slots_all: [{rank:1, slot:'週五 17:20'}], fallback: '', cur_cls: '', cur_slot: '',
  special_note: "會怕水，下水需要老師多留意 It's a bit scary for him"
}, 2, true, false);
assert(personWithSpecial.indexOf("data-special='會怕水，下水需要老師多留意 It&#39;s a bit scary for him'") >= 0,
  '特殊需求裡的單引號也要跳脫成 &#39;：' + personWithSpecial.match(/data-special='[^>]*/)[0]);

var specialEl = makeFakeEl({ name:'吳小弟', home:'西屯', cls:'兒童F', slotrank:'1', submit:'2026-12-05 09:00', allslots:'志1.週五 17:20', fallback:'', curcls:'', curslot:'', reason:'', special:'會怕水，下水需要老師多留意' });
sandbox._els['rv-trial-body'] = { querySelectorAll: function(sel){ return [specialEl]; } };
sandbox._els['rv-trial-tip'] = tipEl;
sandbox.attachTrialTooltips();
tipEl.innerHTML='';
specialEl._fire('mouseenter');
assert(tipEl.innerHTML.indexOf('特殊需求') >= 0, '有特殊需求時彈窗應該出現「特殊需求」這個標籤');
assert(tipEl.innerHTML.indexOf('會怕水，下水需要老師多留意') >= 0, '彈窗內容應該包含實際的特殊需求文字');

var specialElNone = makeFakeEl({ name:'林小美', home:'西屯', cls:'兒童E', slotrank:'1', submit:'2026-12-03 09:00', allslots:'志1.週四 18:00', fallback:'', curcls:'', curslot:'', reason:'', special:'' });
sandbox._els['rv-trial-body'] = { querySelectorAll: function(sel){ return [specialElNone]; } };
sandbox.attachTrialTooltips();
tipEl.innerHTML='';
specialElNone._fire('mouseenter');
assert(tipEl.innerHTML.indexOf('特殊需求') < 0, '沒有特殊需求的人不應該出現「特殊需求」這一行');

// ---- attachTrialFootnoteTooltips()：腳註彈窗也要顯示特殊需求 ----
var dedupedByNameWithSpecial = { '張宇皞': { wls: [{hall:'北屯', class:'親子A', slots:[{rank:1, slot:'週六 11:20'}]}], change_reason: '年紀超過需要升班', special_note: '對奶製品過敏' } };
sandbox._els['rv-trial-fn-tip'] = { style:{}, innerHTML:'' };
sandbox._els['rv-trial-body'] = makeQSAMock([fnEl]);
sandbox.attachTrialFootnoteTooltips(dedupedByNameWithSpecial);
fnEl._fire('mouseenter');
var fnTipHtmlSpecial = sandbox._els['rv-trial-fn-tip'].innerHTML;
assert(fnTipHtmlSpecial.indexOf('特殊需求') >= 0, '腳註彈窗有特殊需求時也應該出現「特殊需求」');
assert(fnTipHtmlSpecial.indexOf('對奶製品過敏') >= 0, '腳註彈窗內容應該包含實際的特殊需求文字');

// ---- Round AN：不續報的學員，原本小灰字腳註完全沒有掛滑鼠提示，Kelvin
// 反應滑鼠移過去應該也要能看到不續報原因（跟換班的footnote共用tip元素跟
// 定位邏輯，走獨立的 .trial-fn-rest class，內容改顯示不續報原因）----
var restFnEl = makeFakeEl({ fnName: '黃宥澄' }, 'trial-fn-rest');
sandbox._els['rv-trial-fn-tip'] = { style:{}, innerHTML:'' };
sandbox._els['rv-trial-body'] = makeQSAMock([restFnEl]);
var dedupedByNameRest = { '黃宥澄': { plan: 'rest', rest_reason: '這季要搬家，下季再回來上課' } };
sandbox.attachTrialFootnoteTooltips(dedupedByNameRest);
restFnEl._fire('mouseenter');
var restTipHtml = sandbox._els['rv-trial-fn-tip'].innerHTML;
assert(restTipHtml.indexOf('不續報') >= 0, '不續報腳註的彈窗應該出現「不續報」標籤');
assert(restTipHtml.indexOf('不續報原因') >= 0, '不續報腳註的彈窗應該出現「不續報原因」這個欄位標籤');
assert(restTipHtml.indexOf('這季要搬家，下季再回來上課') >= 0, '彈窗內容應該包含實際的不續報原因文字');

// 沒有不續報原因資料時，不應該顯示空白或 undefined，要有清楚的提示文字
var restFnElNoReason = makeFakeEl({ fnName: '林小安' }, 'trial-fn-rest');
sandbox._els['rv-trial-fn-tip'] = { style:{}, innerHTML:'' };
sandbox._els['rv-trial-body'] = makeQSAMock([restFnElNoReason]);
sandbox.attachTrialFootnoteTooltips({ '林小安': { plan: 'rest' } });
restFnElNoReason._fire('mouseenter');
var restTipHtmlNoReason = sandbox._els['rv-trial-fn-tip'].innerHTML;
assert(restTipHtmlNoReason.indexOf('undefined') < 0, '沒填不續報原因時不應該顯示 undefined');
assert(restTipHtmlNoReason.indexOf('無不續報原因資料') >= 0, '沒填不續報原因時應該顯示清楚的提示文字');

// 特殊需求在不續報的彈窗裡也要顯示
var restFnElSpecial = makeFakeEl({ fnName: '蔡宜蓁' }, 'trial-fn-rest');
sandbox._els['rv-trial-fn-tip'] = { style:{}, innerHTML:'' };
sandbox._els['rv-trial-body'] = makeQSAMock([restFnElSpecial]);
sandbox.attachTrialFootnoteTooltips({ '蔡宜蓁': { plan: 'rest', rest_reason: '身體不適暫停', special_note: '對海鮮過敏' } });
restFnElSpecial._fire('mouseenter');
var restTipHtmlSpecial = sandbox._els['rv-trial-fn-tip'].innerHTML;
assert(restTipHtmlSpecial.indexOf('特殊需求') >= 0, '不續報腳註彈窗有特殊需求時也應該顯示出來');
assert(restTipHtmlSpecial.indexOf('對海鮮過敏') >= 0, '不續報腳註彈窗內容應該包含實際的特殊需求文字');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
