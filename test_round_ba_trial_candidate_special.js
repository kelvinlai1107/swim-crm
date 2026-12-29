// Round BA：Kelvin反映劃位試排格子裡原班生已經有「特」標籤了，但候補生
// （候補欄位裡的候補卡片）沒有，候補生換進班時也要算進特殊生人數上限
// （Kelvin排學員不會讓一班超過兩個特殊生），所以候補卡片的姓名後面也要
// 顯示「特」標籤。這份測試驗證特殊生旗標從正式生名單一路帶到候補卡片：
// _rvBuildFormalRoster() -> RVbuildWL() -> _trialCandidatesForSlot()
// -> buildPerson()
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

// 蔡宣漢上一季(26S3)坐在西屯 親子B 週六09:30 MA老師的班，座位資料裡
// special===true（正式生名單上標記的特殊生）；這一季填候補單純換時段
// （原班續報、只是想換時段），所以候補卡片出現在"西屯親子B"候補清單裡
sandbox._rvPrevSeasonSlots = function (h) {
  if (h !== 'X') return [];
  return [
    { day: '六', time: '09:30', cls: 'B', teacher: 'MA', students: [{ name: '蔡宣漢', special: true }] },
    { day: '六', time: '11:20', cls: 'B', teacher: 'MA', students: [{ name: '林小美', special: false }] }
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
  extractFn('_rvSetStuMatch') + '\n' +
  extractFn('_rvSpecialBadge'),
  sandbox
);
// _trialCandidatesForSlot()內部用到的全域常數跟函式本身，分開extract再補上
sandbox._TRIAL_CLS_LETTERS = ['N','A','B','C','D','E','F'];
vm.runInContext(extractFn('_trialCandidatesForSlot'), sandbox);

// _trialCandidatesForSlot內部還會用到_trialIsSeated()跟SLOTS_X/SLOTS_B，
// 這裡用最簡化的stub：誰都還沒被拖進任何座位
sandbox._trialIsSeated = function(){ return false; };

sandbox.RV_RAW = [
  { name:'蔡宣漢', hall:'西屯', plan:'change', fallback:'', cur_cls:'西屯親子B', change_reason:'單純原本時間無法安排',
    submit:'2026-12-20 09:00:00', wls:[{hall:'西屯', class:'親子B', slots:[{rank:1, slot:'週六 11:20'}]}] },
  { name:'林小美', hall:'西屯', plan:'change', fallback:'', cur_cls:'西屯親子B', change_reason:'單純原本時間無法安排',
    submit:'2026-12-21 09:00:00', wls:[{hall:'西屯', class:'親子B', slots:[{rank:1, slot:'週六 11:20'}]}] }
];
sandbox.RV_CHOICES = {};
sandbox.RVbuildWL();

var wl = sandbox.RV_WL['西屯親子B'];
assert(Array.isArray(wl) && wl.length === 2, '應該產生2筆"西屯親子B"候補名單資料');
var caiItem = wl.filter(function(x){ return x.name === '蔡宣漢'; })[0];
var linItem = wl.filter(function(x){ return x.name === '林小美'; })[0];
assert(caiItem && caiItem.special === true, '蔡宣漢(正式生名單上special===true)的候補資料special也要是true，實際值：' + (caiItem && caiItem.special));
assert(linItem && linItem.special === false, '林小美(正式生名單上special===false)的候補資料special要是false，實際值：' + (linItem && linItem.special));

var dedupedByName = { '蔡宣漢': { plan:'change' }, '林小美': { plan:'change' } };
var candidates = sandbox._trialCandidatesForSlot('X', '西屯', '六', '11:20', dedupedByName);
var caiCand = candidates.filter(function(x){ return x.name === '蔡宣漢'; })[0];
var linCand = candidates.filter(function(x){ return x.name === '林小美'; })[0];
assert(caiCand && caiCand.special === true, '_trialCandidatesForSlot()產生的候補清單裡，蔡宣漢的special要是true');
assert(linCand && linCand.special === false, '_trialCandidatesForSlot()產生的候補清單裡，林小美的special要是false');

// ---- buildPerson()：候補卡片的姓名後面要用_rvSpecialBadge顯示「特」標籤 ----
vm.runInContext(extractFn('buildPerson'), sandbox);
var htmlCompact = sandbox.buildPerson(caiCand, 0, true, true); // compact模式(候補欄位)
assert(htmlCompact.indexOf('特') >= 0, '候補卡片(compact模式)特殊生要顯示「特」標籤：' + htmlCompact);
var htmlCompactNonSpecial = sandbox.buildPerson(linCand, 1, true, true);
assert(htmlCompactNonSpecial.indexOf('>特<') < 0, '非特殊生的候補卡片不應該顯示「特」標籤：' + htmlCompactNonSpecial);

// 非compact模式(例如學員志願總覽列表)也要一樣顯示
var htmlFull = sandbox.buildPerson(caiCand, 0, true, false);
assert(htmlFull.indexOf('特') >= 0, '候補卡片(非compact模式)特殊生也要顯示「特」標籤：' + htmlFull);

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
