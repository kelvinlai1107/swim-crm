// Round EB：原班下方的「XXX（換班）」，已經換班成功的要顯示橘字，
// 還在候補/被拖回原班/只是座位被別人頂替的維持灰字
const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync(process.argv[2] || (__dirname + '/index.html'), 'utf8');
function extractFn(name) {
  const m = new RegExp('function\\s+' + name + '\\s*\\([^)]*\\)\\s*\\{').exec(html);
  if (!m) throw new Error('function not found: ' + name);
  let i = m.index + m[0].length, depth = 1;
  while (depth > 0) { if (html[i] === '{') depth++; else if (html[i] === '}') depth--; i++; }
  return html.slice(m.index, i);
}
let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }
const ORANGE = '#E65100', GREY = '#8a8a8a';

const body = { innerHTML: '', querySelectorAll: () => [] };
const hallEl = { value: 'X' };
const sb = { console, alert() {}, cmSaveLocal() {}, _rvSpecialBadge: () => '', buildPerson: () => '', _ensureSlotCols() {},
  _trialAttachAutoScroll() {}, attachTrialTooltips() {}, attachTrialFootnoteTooltips() {}, attachTrialSeatTooltips() {}, RVtrialLegendRender() {}, RVtrialIsDone: () => false,
  RV_CHOICES: {}, RV_WL: {}, _trialCtxMenu: null,
  document: { getElementById: (id) => id === 'rv-trial-body' ? body : id === 'rv-trial-hall' ? hallEl : null, querySelectorAll: () => [] } };
sb.window = sb;
vm.createContext(sb);
['RV_TRIAL_COLORS', 'RV_TRIAL_NEW_STATUS'].forEach((v) => vm.runInContext(new RegExp('var ' + v + ' = \\{[\\s\\S]*?\\n\\};').exec(html)[0], sb));
vm.runInContext("var _TRIAL_CLS_LETTERS=['N','A','B','C','D','E','F'];var _TRIAL_LETTER_LABEL={};", sb);
['_trialDedupedByName', '_trialDedupedByNameForSeat', '_trialIsSeated', '_trialSwitchedElsewhere', '_trialCandidatesForSlot', '_trialAvailableSeats',
  '_trialOccupySeat', '_trialVacateSeat', 'RVtrialAssignCandidate', 'RVtrialUnassignCandidate', 'RVtrialRender'].forEach((f) => vm.runInContext(extractFn(f), sb));

const seat = (name) => name ? { order: 1, name, empty: false, _trial: 'keep' } : { order: 1, name: '', empty: true };
const change = (name) => ({ name, hall: '西屯', plan: 'change', submit: '2026-12-20', wls: [] });
function setup() {
  hallEl.value = 'X';
  sb.SLOTS_X = [
    { day: '三', time: '16:30', cls: 'C', teacher: 'JM', col: 0, students: [seat('甲生'), seat('乙生')] },
    { day: '四', time: '09:30', cls: 'D', teacher: 'RB', col: 0, students: [seat(''), seat('')] }];
  sb.SLOTS_B = [{ day: '五', time: '10:40', cls: 'D', teacher: 'TC', col: 0, students: [seat('')] }];
  sb.SEAT_X = []; sb.SEAT_B = [];
  sb.RV_RAW = [change('甲生'), change('乙生')];
  sb._rvGetStuMatch = () => ({}); sb._rvBuildFormalRoster = () => [];
}
function color(name) {
  hallEl.value = 'X'; sb.RVtrialRender();
  const m = [...body.innerHTML.matchAll(/data-fn-name="([^"]+)" style="[^"]*?;color:(#\w+)/g)].filter((x) => x[1] === name);
  return m.length === 1 ? m[0][2] : 'count=' + m.length;
}

setup();
assert(color('甲生') === GREY, '還在候補要是灰字：' + color('甲生'));
sb.RVtrialAssignCandidate('X', '甲生', 1);
assert(color('甲生') === ORANGE, '換到別班後要變橘字：' + color('甲生'));
assert(color('乙生') === GREY, '同班還沒換成功的人不能跟著變橘：' + color('乙生'));
sb.RVtrialUnassignCandidate('X', '甲生');
assert(color('甲生') === GREY, '退回候補後要變回灰字：' + color('甲生'));

setup();
sb.RVtrialAssignCandidate('B', '甲生', 0);
assert(color('甲生') === ORANGE, '換到另一館也算成功：' + color('甲生'));

setup();
sb.RVtrialAssignCandidate('X', '甲生', 1);
sb.RVtrialAssignCandidate('X', '甲生', 0);
assert(color('甲生') !== ORANGE, '被拖回原班不算換班成功：' + color('甲生'));

setup(); // 別人頂替了甲生的座位，但甲生自己還沒換成功
sb.RV_RAW.push(change('丙生'));
sb.RVtrialAssignCandidate('X', '丙生', 0);
assert(color('甲生') === GREY, '座位被頂替但本人還沒換成功，要維持灰字：' + color('甲生'));

setup(); // 問卷姓名跟座位姓名不同，已手動姓名比對
sb.RV_RAW = [change('甲生（小名）')];
sb._rvGetStuMatch = () => ({ '甲生（小名）': 'k' }); sb._rvBuildFormalRoster = () => [{ key: 'k', name: '甲生' }];
assert(color('甲生') === GREY, '姓名比對的學員還在候補要是灰字：' + color('甲生'));
sb.RVtrialAssignCandidate('X', '甲生（小名）', 1);
assert(color('甲生') === ORANGE, '姓名比對的學員換成功要變橘字：' + color('甲生'));

// 觀察用：頂替者離開後的狀態
if (process.env.PROBE) {
  setup(); sb.RV_RAW.push(change('丙生'));
  sb.RVtrialAssignCandidate('X', '甲生', 1); sb.RVtrialAssignCandidate('X', '丙生', 0); sb.RVtrialUnassignCandidate('X', '丙生');
  console.log('PROBE', JSON.stringify(sb.SLOTS_X.map((s) => s.students)), color('甲生'));
  sb.RVtrialUnassignCandidate('X', '甲生'); console.log('PROBE2', JSON.stringify(sb.SLOTS_X.map((s) => s.students)));
}
console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
