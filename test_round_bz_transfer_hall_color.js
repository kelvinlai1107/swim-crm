// Round BZ：Kelvin反映劃位試排裡，換館生（候補志願跟原本館別不同，被拖
// 進班級）現在跟同館內的換班生共用同一種橘底，看不出差異，要求換館生改用
// 藍色區分；原本的「換班生，候補沒談成回原班」淺紫底跟新的藍色太像，改成
// 白底紫字，文字也簡化成「候補沒成功回原班」。這個測試驗證：
// 1) RVtrialAssignCandidate算出來的crossHallAssign邏輯本身要對（候補志願
//    記錄的原本館別跟目標班級館別不同才算換館生）
// 2) _trialOccupySeat收到crossHall參數時，會把seat._crossHall正確記下來；
//    forceKeep(搬回原班變成普通原班續報)時要清掉這個標記
// 3) RV_TRIAL_COLORS要有transferIn(藍)這個新類別，而且底色說明(legend)、
//    座位格子渲染都要用得到
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

function extractLine(varName) {
  const re = new RegExp('var ' + varName + ' = [^;]*;');
  const m = re.exec(html);
  if (!m) throw new Error('line not found: var ' + varName);
  return m[0];
}
function extractFn(name) {
  const start = html.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  let i = html.indexOf('{', start) + 1;
  let depth = 1;
  while (depth > 0 && i < html.length) {
    if (html[i] === '{') depth++;
    else if (html[i] === '}') depth--;
    i++;
  }
  return html.slice(start, i);
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

// ---- (1) RVtrialAssignCandidate裡算crossHallAssign的那兩行邏輯本身要對 ----
function evalCrossHall(hall, resolvedForTarget) {
  const lines = extractLine('targetHallZh') + '\n' + extractLine('crossHallAssign') + '\nreturn crossHallAssign;';
  const fn = new Function('hall', 'resolvedForTarget', lines);
  return fn(hall, resolvedForTarget);
}
assert(evalCrossHall('X', { hall: '北屯' }) === true, '候補志願記錄的原本館別(北屯)跟目標班級館別(西屯/X)不同，應該算換館生');
assert(evalCrossHall('X', { hall: '西屯' }) === false, '候補志願記錄的原本館別(西屯)跟目標班級館別(西屯/X)相同，不應該算換館生');
assert(evalCrossHall('B', { hall: '北屯' }) === false, '候補志願記錄的原本館別(北屯)跟目標班級館別(北屯/B)相同，不應該算換館生');
assert(evalCrossHall('B', { hall: '西屯' }) === true, '候補志願記錄的原本館別(西屯)跟目標班級館別(北屯/B)不同，應該算換館生');
assert(evalCrossHall('X', null) === false, '對不到填表資料(resolvedForTarget是null)時，不應該誤判成換館生');
assert(evalCrossHall('X', {}) === false, '填表資料裡沒有hall欄位時，不應該誤判成換館生');

// ---- (2) _trialOccupySeat收到crossHall參數時，要把seat._crossHall記下來 ----
(function () {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox._trialDedupedByName = function () { return {}; };
  const code = extractFn('_trialOccupySeat');
  const vm = require('vm');
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  var seat = { empty: true, order: '1' };
  var sl = { teacher: 'MA', day: '三', time: '10:40', cls: 'A', students: [seat] };
  var slots = [sl];
  sandbox.SLOTS_X = slots;
  sandbox.SEAT_X = [];

  sandbox._trialOccupySeat('X', 0, 0, '林小美', null, null, false, true);
  assert(seat._trial === 'switchin', '佔用座位後_trial應該是switchin');
  assert(seat._crossHall === true, '傳入crossHall=true時，seat._crossHall應該被記成true');

  // 同一個座位被另一個「不是換館生」的人佔用，_crossHall要正確覆寫成false，
  // 不能殘留前一個人是換館生的舊值
  sandbox._trialOccupySeat('X', 0, 0, '王小明', null, null, false, false);
  assert(seat._crossHall === false, '傳入crossHall=false時，應該覆寫掉前一個人殘留的true，不能殘留舊值');

  // forceKeep(搬回原班變成普通原班續報)時，_crossHall要清掉
  sandbox._trialOccupySeat('X', 0, 0, '張小華', null, null, false, true);
  assert(seat._crossHall === true, '前置條件：先標成換館生');
  sandbox._trialOccupySeat('X', 0, 0, '張小華', null, null, true, false);
  assert(seat._trial === 'keep', 'forceKeep時應該恢復成普通原班續報(keep)');
  assert(!seat._crossHall, 'forceKeep時應該清掉_crossHall標記，不是換館生專屬底色的情境了');
})();

// ---- (3) RV_TRIAL_COLORS要有transferIn，而且底色說明/座位渲染都要用到 ----
assert(html.indexOf("transferIn: {label:'換館生（候補遞補進來）'") >= 0,
  'RV_TRIAL_COLORS應該要有新的transferIn(換館生)類別');
assert(html.indexOf('RV_TRIAL_COLORS.transferIn.bg') >= 0 && html.indexOf('RV_TRIAL_COLORS.transferIn.fg') >= 0,
  '底色說明(legend)要用到RV_TRIAL_COLORS.transferIn');
const renderBlockIdx = html.indexOf("var _trialColorKey = isBackHome ? 'backHome' : (r.crossHall ? 'transferIn' : 'switchin');");
assert(renderBlockIdx >= 0, '座位格子渲染要依isBackHome/crossHall三選一決定底色類別(backHome/transferIn/switchin)');
assert(html.indexOf("rows.push({type:'student', name:s.name, trial:s._trial, seatIdx:si, newStatus:s._newStatus, movedFrom:s._movedFrom, special:s.special, crossHall:s._crossHall});") >= 0,
  'buildDisplayRows整理座位列時要把s._crossHall一併帶出來，渲染才讀得到');

// ---- (4) 2026-12-30新增：Kelvin反映劃位試排座位格子滑鼠移上去的彈窗，
// 換館生標題還是寫「換班生」，要改顯示「換館生」區分 ----
function extractLine(varName) {
  const re = new RegExp('var ' + varName + ' = [^;]*;');
  const m = re.exec(html);
  if (!m) throw new Error('line not found: var ' + varName);
  return m[0];
}
assert(html.indexOf('data-crosshall="1"') >= 0,
  '座位格子渲染換班生/換館生時，要標記data-crosshall屬性，彈窗才能判斷');
assert(html.indexOf("var crossHallAttr = (r.crossHall && !isBackHome) ? ' data-crosshall=\"1\"' : '';") >= 0,
  'crossHallAttr要排除isBackHome的情況（候補沒成功回原班不應該被標成換館生）');
(function () {
  const lines = extractLine('_tipLabel') + '\nreturn _tipLabel;';
  const fn = new Function('el', lines);
  assert(fn({ dataset: { crosshall: '1' } }) === '換館生', '彈窗標題：有data-crosshall標記時應該顯示「換館生」');
  assert(fn({ dataset: {} }) === '換班生', '彈窗標題：沒有data-crosshall標記時（同館換班生）應該維持顯示「換班生」');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
