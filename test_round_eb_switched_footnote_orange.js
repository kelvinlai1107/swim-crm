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
const ORANGE = '#E65100', GREY = '#6b6b6b';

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

// ---- 換班成功後，原班座位不能再把本人放回去（同一個人佔兩個班） ----
const where = (name) => [].concat(sb.SLOTS_X, sb.SLOTS_B).map((s) => s.cls + s.students.filter((x) => x.name === name && !x.empty).length).join(',');
setup(); // 丙生補進甲生的原座位、又被移走
sb.RV_RAW.push(change('丙生'));
sb.RVtrialAssignCandidate('X', '甲生', 1);
sb.RVtrialAssignCandidate('X', '丙生', 0);
sb.RVtrialUnassignCandidate('X', '丙生');
assert(where('甲生') === 'C0,D1,D0', '頂替者離開後，甲生只能坐在新班：' + where('甲生'));
assert(color('甲生') === ORANGE, '備註要留著而且是橘字：' + color('甲生'));
sb.RVtrialUnassignCandidate('X', '甲生');
assert(where('甲生') === 'C1,D0,D0', '之後甲生要能正常退回候補、復原到原班：' + where('甲生'));
assert(color('甲生') === GREY, '退回候補後是灰字、而且只有一筆備註：' + color('甲生'));

setup(); // 換成功 → 拖回原班 → 又換到別班
sb.SLOTS_X.push({ day: '五', time: '09:30', cls: 'E', teacher: 'TC', col: 0, students: [seat('')] });
sb.RVtrialAssignCandidate('X', '甲生', 1);
sb.RVtrialAssignCandidate('X', '甲生', 0);
sb.RVtrialAssignCandidate('X', '甲生', 2);
assert(where('甲生') === 'C0,D0,E1,D0', '來回搬動後只能佔一個座位：' + where('甲生'));
assert(color('甲生') === ORANGE, '來回搬動後備註仍是橘字：' + color('甲生'));

setup(); // 先標成留在原班，後來又換成功
sb.RVtrialAssignCandidate('X', '甲生', 0);
sb.RVtrialAssignCandidate('X', '甲生', 1);
assert(where('甲生') === 'C0,D1,D0' && color('甲生') === ORANGE, '先留原班後換成功，備註不能消失：' + where('甲生') + ' ' + color('甲生'));

setup(); // 甲生沒換成功、座位被頂替，頂替者離開後要照舊放回原班
sb.RV_RAW.push(change('丙生'));
sb.RVtrialAssignCandidate('X', '丙生', 0);
sb.RVtrialUnassignCandidate('X', '丙生');
assert(where('甲生') === 'C1,D0,D0' && color('甲生') === GREY, '還沒換成功的人，頂替者離開後要放回原班：' + where('甲生'));

// ---- 正式生跟下面換班/不續報要有區隔線；沒有備註的班級不能多出空的灰色區塊 ----
setup();
sb.RVtrialRender();
assert(body.innerHTML.split('trial-fn-zone').length - 1 === 1, '只有有換班/不續報備註的班級才要有區隔區塊');
assert(body.innerHTML.indexOf('trial-fn-zone') < body.innerHTML.indexOf('trial-fn-change'), '備註要包在區隔區塊裡');
assert(body.innerHTML.split('<div').length === body.innerHTML.split('</div>').length, 'div開關標籤要成對');

// ---- 備註排序：候補中換班(灰) → 換班成功(橘) → 不續報；不續報字體大小粗細跟換班一樣 ----
setup();
sb.SLOTS_X[0].students = ['戊生', '甲生', '乙生', '己生'].map(seat);
sb.RV_RAW = [Object.assign(change('戊生'), { plan: 'rest' }), change('甲生'), change('乙生'), change('己生')];
sb.RVtrialAssignCandidate('X', '甲生', 1);
sb.RVtrialRender();
const fns = [...body.innerHTML.matchAll(/data-fn-name="([^"]+)" style="([^"]*)"/g)];
assert(fns.map((x) => x[1]).join() === '乙生,己生,甲生,戊生', '備註排序不對：' + fns.map((x) => x[1]).join());
const font = (x) => x[2].match(/font-size:[^;]+|font-weight:[^;]+/g).join();
assert(font(fns[0]) === font(fns[3]), '不續報的字體大小/粗細要跟換班一樣：' + font(fns[0]) + ' / ' + font(fns[3]));

// ---- 候補沒成功回原班：不管是怎麼回來的，都要是白底紫字，不能是換班成功的橘底 ----
const seatStyle = (name) => { sb.RVtrialRender(); const x = new RegExp('trial-seat-switchin" data-name="' + name + '"[^>]*?background:(#\\w+);color:(#\\w+)').exec(body.innerHTML); return x ? x[1] + '/' + x[2] : 'none'; };
setup(); // 張睿恩的情況：原班座位先被丙生頂替，之後本人才從候補名單拖回原班
sb.RV_RAW.push(change('丙生'));
sb.RVtrialAssignCandidate('X', '丙生', 0);
assert(seatStyle('丙生') === '#FFE0B2/#C62828', '真正換進來的人維持橘底：' + seatStyle('丙生'));
sb.RVtrialAssignCandidate('X', '甲生', 0);
assert(seatStyle('甲生') === '#fff/#722ED1', '座位被頂替後才回原班，要是白底紫字：' + seatStyle('甲生'));
assert(seatStyle('丙生') === '#FFE0B2/#C62828', '同班真正換進來的人不受影響：' + seatStyle('丙生'));

setup(); // 換到別班後再拖回原班
sb.RVtrialAssignCandidate('X', '甲生', 1);
assert(seatStyle('甲生') === '#FFE0B2/#C62828', '換到別班是橘底：' + seatStyle('甲生'));
sb.RVtrialAssignCandidate('X', '甲生', 0);
assert(seatStyle('甲生') === '#fff/#722ED1', '拖回原班是白底紫字：' + seatStyle('甲生'));

setup(); // 問卷姓名跟座位姓名不同（姓名比對）的人拖回原班
sb.RV_RAW = [change('甲生（小名）'), change('乙生')];
sb._rvGetStuMatch = () => ({ '甲生（小名）': 'k' }); sb._rvBuildFormalRoster = () => [{ key: 'k', name: '甲生' }];
sb.RVtrialAssignCandidate('X', '甲生（小名）', 0);
assert(seatStyle('甲生（小名）') === '#fff/#722ED1', '姓名比對的人拖回原班也要白底紫字：' + seatStyle('甲生（小名）'));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
