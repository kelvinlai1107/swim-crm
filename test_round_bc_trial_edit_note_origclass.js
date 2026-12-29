// Round BC：
// 1) 候補生被拖進正式生座位(橘底)後，滑鼠移上去的彈窗要能看到原班資訊
//    （之前只有手動搬動原班續報學員才看得到，真的從候補名單換進來的反而
//    看不到）
// 2) 橘底的候補生卡片要能直接點擊開啟編輯填表資料視窗，不用切去續報表單
//    填寫分頁；沒有填表紀錄的（純原班續報)不應該加這個點擊事件
//
// （這個測試檔原本還涵蓋候補卡片「備註」自由文字欄位的新增/編輯/顯示，
// 2026-12-29 Kelvin反映這個備註欄位不需要了，index.html裡已經整個拿掉
// 該功能，這裡也一併移除對應的測試，只保留原班資訊跟onclick這兩項仍然
// 有效的驗證，另外補上一條regression guard確保備註欄位不會被誤加回來）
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

// ---- regression guard：備註欄位(rv-edit-note / data-note)不應該再出現 ----
assert(html.indexOf('id="rv-edit-note"') < 0,
  '候補學員編輯視窗不應該再有備註欄位(rv-edit-note)，Kelvin反映這個欄位已經不需要了');
assert(html.indexOf("data-note='") < 0,
  '候補卡片不應該再輸出data-note屬性，備註功能已經整個移除');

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
  extractFn('_trialDedupedByName'),
  sandbox
);

sandbox.RV_RAW = [
  { name:'許小婷', hall:'西屯', plan:'change', fallback:'', cur_cls:'西屯幼兒C',
    change_reason:'能力升級要換班',
    submit:'2026-12-20 09:00:00', wls:[{hall:'西屯', class:'幼兒D', slots:[{rank:1, slot:'週三 16:30'}]}] }
];
sandbox.RV_CHOICES = {};

// ---- attachTrialSeatTooltips()：候補生拖進正式生座位(橘底)後，彈窗要能
// 看到原班資訊，就算沒有movedfrom(真的從候補名單換進來的，不是手動搬原
// 班續報學員) ----
sandbox._rvGetStuMatch = function(){ return {}; };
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
vm.runInContext(extractFn('_rvShortReason'), sandbox);
vm.runInContext(extractFn('attachTrialSeatTooltips'), sandbox);
var seatEl = makeFakeEl({ name:'許小婷', movedfrom:'' });
elements['rv-trial-body'] = { querySelectorAll: function(){ return [seatEl]; } };
var dedupedByName = sandbox._trialDedupedByName();
sandbox.attachTrialSeatTooltips(dedupedByName);
seatEl._fire('mouseenter');
var seatOut = tipEl.innerHTML;
assert(seatOut.indexOf('原班：幼兒C') >= 0,
  '橘底彈窗就算沒有movedfrom，也要顯示真正從候補名單換進來的換班生的原班資訊，實際內容：' + seatOut);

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

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
