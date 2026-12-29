// Round AV：問卷「我是因為... Because....」換班原因的選項文字是中英文對
// 照（給家長雙語閱讀用），完整顯示在彈窗/候補表格裡太佔空間，Kelvin指定
// 要把4個已知選項顯示成簡短的中文版本：
//   單純原本時間無法安排... -> 原時間無法
//   年紀超過需要升班...     -> 年紀超過
//   能力升級要換班...       -> 能力升級
//   其他...                 -> 其他
// 資料本身不變，只有顯示時套用_rvShortReason()這個函式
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
const vm = require('vm');
vm.createContext(sandbox);
vm.runInContext(extractFn('_rvShortReason'), sandbox);

assert(sandbox._rvShortReason("單純原本時間無法安排 It's simply because I couldn't arrange the original time.") === '原時間無法',
  '選項1應該顯示成「原時間無法」');
assert(sandbox._rvShortReason('年紀超過需要升班 The student needs to move up to the next level due to age.') === '年紀超過',
  '選項2應該顯示成「年紀超過」');
assert(sandbox._rvShortReason('能力升級要換班 I need to change to a different class due to skill/ability advancement.') === '能力升級',
  '選項3應該顯示成「能力升級」');
assert(sandbox._rvShortReason('其他 else') === '其他', '選項4（純選「其他」沒有自訂文字）應該顯示成「其他」');
assert(sandbox._rvShortReason('其他：小朋友自己想換班') === '其他',
  '選項4選「其他」並填寫自訂文字時，也應該只顯示「其他」，不要把自訂文字一起顯示出來（Kelvin明確要求顯示"其他"就好）');

// 空值/undefined 不應該噴錯誤，原樣帶過（空字串）
assert(sandbox._rvShortReason('') === '', '空字串應該原樣回傳空字串');
assert(sandbox._rvShortReason(undefined) === '', 'undefined不應該噴錯誤，應該回傳空字串');
assert(sandbox._rvShortReason(null) === '', 'null不應該噴錯誤，應該回傳空字串');

// 不認得的文字（例如舊資料格式、手動代填輸入的自訂原因）原樣顯示，不要
// 憑空消失資訊
assert(sandbox._rvShortReason('手動代填：家長電話說換班') === '手動代填：家長電話說換班',
  '不認得的自訂文字應該原樣顯示，不應該被誤判成任何一個已知選項');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
