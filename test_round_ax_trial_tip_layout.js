// Round AX：候補卡片彈窗版面調整（Kelvin 2026-12-29 要求）：
// 第二行只留館別+本格志願，拿掉中間的班別；班別移到第三行跟原班
// 時段合併顯示成「<精準班別> （原班時段）」，不再顯示模糊的cur_cls
// （例如"親子A/B"）、也拿掉"原班："這個字樣前綴；填單時間改放到
// 彈窗最下面一行（後備方案之後）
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
sandbox.window.innerWidth = 1200; sandbox.window.innerHeight = 800;
sandbox.document = {
  getElementById: function(id){ return sandbox._els[id]; },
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

vmRun(extractFn('_rvShortReason'));
vmRun(extractFn('attachTrialTooltips'));

var tipEl = { style:{}, innerHTML:'' };
sandbox._els = { 'rv-trial-tip': tipEl };

// ---- 有比對到原班時段 + 有後備方案：驗證完整版面順序 ----
var elFull = makeFakeEl({
  name:'楊芊柔', home:'西屯', cls:'親子B', slotrank:'1',
  submit:'2026-12-26 13:00', allslots:'志1.週六 09:20', fallback:'回到原時段',
  curcls:'親子A/B', curslot:'週六 09:30 MA', reason:'能力升級要換班 I need to change...'
});
sandbox._els['rv-trial-body'] = { querySelectorAll: function(){ return [elFull]; } };
sandbox.attachTrialTooltips();
elFull._fire('mouseenter');
var out = tipEl.innerHTML;

assert(out.indexOf('西屯館 · 本格') >= 0, '第二行應該是「西屯館 · 本格 志X」，中間不應該再插入班別');
assert(out.indexOf('西屯館 · 親子B · 本格') < 0, '第二行不應該再出現班別（親子B 已改放到第三行）');
assert(out.indexOf('親子B（週六 09:30 MA）') >= 0, '第三行要用精準班別(cls)「親子B」合併原班時段，格式「親子B（週六 09:30 MA）」');
assert(out.indexOf('親子A/B') < 0, '不應該再顯示模糊的cur_cls寫法「親子A/B」');
assert(out.indexOf('原班：') < 0, '第三行不應該再有「原班：」這個字樣前綴');

var idxFallback = out.indexOf('後備：回到原時段');
var idxSubmit = out.indexOf('填單：2026-12-26 13:00');
assert(idxFallback >= 0, '應該顯示後備方案');
assert(idxSubmit >= 0, '應該顯示填單時間');
assert(idxSubmit > idxFallback, '填單時間要放在後備方案之後（最下面一行）');

// ---- 沒有後備方案時：填單時間仍要是最後一行，且分隔線要在填單這行上面 ----
var elNoFallback = makeFakeEl({
  name:'林小美', home:'北屯', cls:'幼兒C', slotrank:'2',
  submit:'2026-12-01 10:00:00', allslots:'志1.週三 16:20', fallback:'',
  curcls:'', curslot:'', reason:''
});
sandbox._els['rv-trial-body'] = { querySelectorAll: function(){ return [elNoFallback]; } };
sandbox.attachTrialTooltips();
tipEl.innerHTML = '';
elNoFallback._fire('mouseenter');
var out2 = tipEl.innerHTML;
assert(out2.indexOf('後備') < 0, '沒有後備方案時不應該顯示「後備」');
assert(out2.indexOf('填單：2026-12-01 10:00:00') >= 0, '填單時間仍要顯示');
assert(out2.indexOf("border-top:1px solid var(--bd);font-size:11px;color:var(--tx3)'>填單：") >= 0,
  '沒有後備方案時，分隔線要直接出現在填單這一行上面');

// ---- 沒有原班時段資料(curslot空)時，第三行只顯示班別，不要出現空括號 ----
var elNoCurslot = makeFakeEl({
  name:'新生甲', home:'西屯', cls:'兒童E', slotrank:'1',
  submit:'2026-12-04 09:00:00', allslots:'志1.週五 18:00', fallback:'',
  curcls:'', curslot:'', reason:''
});
sandbox._els['rv-trial-body'] = { querySelectorAll: function(){ return [elNoCurslot]; } };
sandbox.attachTrialTooltips();
tipEl.innerHTML = '';
elNoCurslot._fire('mouseenter');
var out3 = tipEl.innerHTML;
assert(out3.indexOf('兒童E') >= 0, '即使沒有原班時段資料，第三行也要顯示班別代號');
assert(out3.indexOf('兒童E（') < 0, '沒有原班時段資料時不應該出現空括號');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
