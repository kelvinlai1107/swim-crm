// Round AO：劃位試排裡橘底「換班生」卡片（坐在班級格子裡的，不是候補名單
// 欄那張）滑鼠移上去原本完全沒有任何提示。Kelvin希望：真的從候補名單拖
// 進來的換班生要顯示他填表的換班志願資訊；原本是「原班續報」被手動拖來
// 協調換班需求的，沒有候補志願資料，改顯示他原本坐的原班時段。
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
sandbox.window.innerWidth = 1200; sandbox.window.innerHeight = 800;

function vmRun(code) {
  const vm = require('vm');
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
}

function makeFakeEl(dataset) {
  var handlers = {};
  return {
    dataset: dataset,
    addEventListener: function(evt, fn){ handlers[evt]=fn; },
    _fire: function(evt){ handlers[evt](); },
    getBoundingClientRect: function(){ return { right:100, left:50, top:100 }; }
  };
}
function makeQSAMock(elsArray) {
  return { querySelectorAll: function(sel){
    // attachTrialSeatTooltips 只查一種 class(.trial-seat-switchin)，不用像
    // attachTrialFootnoteTooltips那樣分兩種篩選，但還是檢查selector字串以防萬一
    if(sel === '.trial-seat-switchin') return elsArray;
    return [];
  } };
}

sandbox._els = {};
sandbox.document = {
  getElementById: function(id){ return sandbox._els[id]; },
  createElement: function(){ return { style:{}, id:'', dataset:{} }; },
  body: { appendChild: function(){} }
};

vmRun(extractFn('_rvShortReason'));
vmRun(extractFn('attachTrialSeatTooltips'));

// ---- Case 1：真的從候補名單拖進來的換班生（plan==='change'，有候補志願
// 資料）——彈窗要顯示換班志願資訊，不是原班時段 ----
(function(){
  var tipEl = { style:{}, innerHTML:'' };
  sandbox._els['rv-trial-tip'] = tipEl;
  var el = makeFakeEl({ name:'吳小弟' }); // 沒有 data-movedfrom，因為是真的候補拖進來的
  sandbox._els['rv-trial-body'] = makeQSAMock([el]);
  var dedupedByName = { '吳小弟': { plan:'change', change_reason:'能力升級要換班', submit:'2026-12-01 10:00:00',
    wls:[{hall:'西屯', class:'兒童F', slots:[{rank:1, slot:'週五 17:20'}]}] } };
  sandbox.attachTrialSeatTooltips(dedupedByName);
  el._fire('mouseenter');
  var out = tipEl.innerHTML;
  assert(out.indexOf('換班生') >= 0, 'Case1: 彈窗標題要標示「換班生」');
  // 2026-12-29起：換班原因改成只顯示簡短的中文版本（_rvShortReason）
  assert(out.indexOf('能力升級') >= 0 && out.indexOf('能力升級要換班') < 0,
    'Case1: 應該顯示簡短版的換班原因（能力升級），不是完整原文（能力升級要換班）');
  assert(out.indexOf('週五 17:20') >= 0, 'Case1: 應該顯示候補志願時段');
  assert(out.indexOf('填單') >= 0, 'Case1: 應該顯示填單時間');
  assert(out.indexOf('原班時段') < 0, 'Case1: 不應該顯示「原班時段」字樣，這是真的候補換班生，不是原班續報被移動的');
})();

// ---- Case 2：原本「原班續報」被Kelvin手動拖去別的時段協調換班需求的，
// resolved.plan是'same'、沒有候補志願資料——彈窗要改顯示原班時段 ----
(function(){
  var tipEl = { style:{}, innerHTML:'' };
  sandbox._els['rv-trial-tip'] = tipEl;
  var el = makeFakeEl({ name:'黃小明', movedfrom:'幼兒C 週二 09:30' });
  sandbox._els['rv-trial-body'] = makeQSAMock([el]);
  var dedupedByName = { '黃小明': { plan:'same', submit:'2026-12-01 10:00:00' } };
  sandbox.attachTrialSeatTooltips(dedupedByName);
  el._fire('mouseenter');
  var out = tipEl.innerHTML;
  assert(out.indexOf('原班') >= 0, 'Case2: 應該顯示「原班」相關字樣');
  assert(out.indexOf('幼兒C 週二 09:30') >= 0, 'Case2: 應該顯示原本坐的班級/時段');
  assert(out.indexOf('換班原因') < 0, 'Case2: 不應該顯示換班原因（這個人根本沒填過換班候補志願）');
})();

// ---- Case 3：特殊需求欄位在換班生彈窗裡也要顯示（不管是哪一種來源）----
(function(){
  var tipEl = { style:{}, innerHTML:'' };
  sandbox._els['rv-trial-tip'] = tipEl;
  var el = makeFakeEl({ name:'蔡小寶', movedfrom:'兒童E 週四 17:00' });
  sandbox._els['rv-trial-body'] = makeQSAMock([el]);
  var dedupedByName = { '蔡小寶': { plan:'same', special_note:'對花生過敏' } };
  sandbox.attachTrialSeatTooltips(dedupedByName);
  el._fire('mouseenter');
  var out = tipEl.innerHTML;
  assert(out.indexOf('特殊需求') >= 0, 'Case3: 應該顯示特殊需求標籤');
  assert(out.indexOf('對花生過敏') >= 0, 'Case3: 應該顯示實際的特殊需求文字');
})();

// ---- Case 4：既沒有候補志願資料、也沒有movedFrom（理論上不該發生，但
// 防呆一下）——至少不能噴錯誤，顯示「無志願填寫資訊」----
(function(){
  var tipEl = { style:{}, innerHTML:'' };
  sandbox._els['rv-trial-tip'] = tipEl;
  var el = makeFakeEl({ name:'未知學員' });
  sandbox._els['rv-trial-body'] = makeQSAMock([el]);
  sandbox.attachTrialSeatTooltips({});
  el._fire('mouseenter');
  var out = tipEl.innerHTML;
  assert(out.indexOf('無志願填寫資訊') >= 0, 'Case4: 沒有任何資料時應該顯示清楚的提示文字，不能顯示undefined或空白');
  assert(out.indexOf('undefined') < 0, 'Case4: 不應該出現undefined字樣');
})();

// ---- Case 5(2026-12-29新增)：既是真的從候補名單填表過的換班生(plan===
// 'change'，有候補志願資料)，同時又是從某個原班續報座位被手動拖過來的
// (有movedFrom)——Kelvin的實際情境(張可柔)：兩種資訊都要顯示，不能像
// 原本的if/else互斥寫法一樣，有候補志願資料就看不到原班資訊。原班資訊
// 也要帶老師代號，不是只有班級/星期/時段 ----
(function(){
  var tipEl = { style:{}, innerHTML:'' };
  sandbox._els['rv-trial-tip'] = tipEl;
  var el = makeFakeEl({ name:'張可柔', movedfrom:'週五 10:30 A班 MA' });
  sandbox._els['rv-trial-body'] = makeQSAMock([el]);
  var dedupedByName = { '張可柔': { plan:'change', change_reason:'單純原本時間無法安排', submit:'2026-12-29 07:01:58',
    wls:[{hall:'西屯', class:'親子A', slots:[{rank:1, slot:'週四 10:30'}]}] } };
  sandbox.attachTrialSeatTooltips(dedupedByName);
  el._fire('mouseenter');
  var out = tipEl.innerHTML;
  assert(out.indexOf('原時間無法') >= 0 && out.indexOf('單純原本時間無法安排') < 0,
    'Case5: 應該照樣顯示簡短版的換班原因（原時間無法），不是完整原文');
  assert(out.indexOf('週四 10:30') >= 0, 'Case5: 應該照樣顯示候補志願時段');
  assert(out.indexOf('填單') >= 0, 'Case5: 應該照樣顯示填單時間');
  assert(out.indexOf('原班') >= 0, 'Case5: 就算有候補志願資料，也要一併顯示原班資訊');
  assert(out.indexOf('週五 10:30 A班 MA') >= 0, 'Case5: 原班資訊要包含老師代號(MA)，不是只有班級/星期/時段');
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
