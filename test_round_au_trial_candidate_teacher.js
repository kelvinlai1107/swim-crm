// Round AU：劃位試排候補名單欄位的候補卡片，滑鼠移上去的彈窗裡「原班」
// 資訊原本只有星期+時段(例如"週五 10:30")，看不出是哪個老師的班。Kelvin
// 反映彈窗裡的原班資訊也要有老師資訊，跟換班生座位彈窗(attachTrialSeatTooltips)
// 的原班資訊修法一致。這裡測RVbuildWL()產生的cur_slot要包含老師代號，
// 來源是對照正式生名單比對到的實際資料(matched.teacher)，不是問卷自己
// 填的cur_cls文字（那個欄位格式不乾淨、也不一定有老師資訊）。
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

// 跟test_round_y_stu_edit_match.js同一套簡化作法：直接假造「上一季正式
// 生名單」，不用真的跑cmPrevSeasonCode那整套學期行事曆邏輯
sandbox._rvPrevSeasonSlots = function (h) {
  if (h !== 'X') return [];
  return [
    { day: '五', time: '10:30', cls: 'A', teacher: 'MA', students: [{ name: '張可柔' }] }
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

sandbox.RV_RAW = [
  { name:'張可柔', hall:'西屯', plan:'change', fallback:'', cur_cls:'西屯親子A', change_reason:'單純原本時間無法安排',
    submit:'2026-12-29 07:01:58', wls:[{hall:'西屯', class:'親子A', slots:[{rank:1, slot:'週四 10:30'}]}] }
];
sandbox.RV_CHOICES = {};

sandbox.RVbuildWL();

var wl = sandbox.RV_WL['西屯親子A'];
assert(Array.isArray(wl) && wl.length === 1, '應該產生1筆候補名單資料');
var item = wl[0];
assert(item.cur_slot.indexOf('MA') >= 0, 'cur_slot要包含老師代號(MA)，實際值："' + item.cur_slot + '"');
assert(item.cur_slot.indexOf('週五') >= 0 && item.cur_slot.indexOf('10:30') >= 0,
  'cur_slot要保留原本就有的星期/時段資訊，實際值："' + item.cur_slot + '"');
assert(item.cur_cls === '西屯親子A', 'cur_cls應該維持問卷自己填的原始文字不變（這欄不處理老師資訊）');
// 2026-12-29起：cur_cls_matched是新加的欄位，裝對照正式生名單比對到的
// 精準單一班別代號（這裡是'A'對應'親子A'），跟候補名單卡片的目標班別
// (cls_label)、問卷自填的模糊cur_cls文字都是分開的三件事
assert(item.cur_cls_matched === '親子A', 'cur_cls_matched要是對照正式生名單比對到的精準班別代號，實際值："' + item.cur_cls_matched + '"');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
