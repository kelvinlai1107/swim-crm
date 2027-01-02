// Round EC：劃位試排彈窗的「原班」要顯示上一季(26S3)的班級，不是這一季
// 班級管理改過班別之後的樣子（蘇湘甯、陳祈翰：26S3是C班，27S1改成D班）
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

const C = { hallZh: '西屯', letter: 'C', day: '二', time: '18:40', teacher: 'JM' };
const R = (name, o) => Object.assign({ name }, C, o);
const roster = [R('蘇湘甯'), R('劉羽希'), R('未填生'), R('同名生'), R('同名生', { time: '09:30' }), R('別館生', { hallZh: '北屯' })];
const change = (name) => ({ name, plan: 'change', wls: [] });
const susu = change('蘇湘甯'), liu = change('劉羽希（海螺）');
const dedup = { '蘇湘甯': susu, '劉羽希（海螺）': liu, '劉羽希': liu, '新人': change('新人') };

function tip(name, movedfrom) {
  let enter; const tipEl = { style: {}, innerHTML: '' };
  const el = { dataset: { name, movedfrom }, addEventListener: (n, f) => { if (n === 'mouseenter') enter = f; }, getBoundingClientRect: () => ({ right: 0, left: 0, top: 0 }) };
  const body = { querySelectorAll: () => [el] };
  const sb = { innerWidth: 1000, innerHeight: 800, _rvShortReason: (x) => x, _TRIAL_LETTER_LABEL: { C: '幼兒C', D: '幼兒D' },
    _rvMatchRoster: () => ({ roster, matchedByName: { '蘇湘甯': roster[0], '劉羽希（海螺）': roster[1] } }),
    document: { getElementById: (id) => id === 'rv-trial-tip' ? tipEl : id === 'rv-trial-body' ? body : { value: 'X' } } };
  sb.window = sb; vm.createContext(sb); vm.runInContext(extractFn('attachTrialSeatTooltips'), sb);
  sb.attachTrialSeatTooltips(dedup); enter();
  return (tipEl.innerHTML.match(/原班：[^<]*/g) || []).join('|');
}
const now = '週二 18:40 D班 JM', want = '原班：幼兒C（週二 18:40 JM）';
assert(tip('蘇湘甯', now) === want, '要顯示上一季的C班：' + tip('蘇湘甯', now));
assert(tip('蘇湘甯') === want, '沒有movedfrom的也一樣：' + tip('蘇湘甯'));
assert(tip('劉羽希', now) === want, '問卷姓名不同、已姓名比對的也一樣：' + tip('劉羽希', now));
assert(tip('未填生', now) === want, '還沒填表的人用姓名找上一季：' + tip('未填生', now));
assert(tip('同名生', now) === '原班：' + now, '同館同名兩位不猜，退回原本顯示：' + tip('同名生', now));
assert(tip('別館生', now) === '原班：' + now, '不能拿另一館的同名學員：' + tip('別館生', now));
assert(tip('新人', now) === '原班：' + now, '上一季沒有這個人，退回原本顯示：' + tip('新人', now));
console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
