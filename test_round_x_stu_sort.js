// Round X：學員志願總覽統一排序，不論手動 Excel 匯入或 Webhook 自動匯入，
// 都按填表時間從新到舊排列
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

const m = /var data=RV_RAW\.filter\(function\(e\)\{[\s\S]*?\}\)\.sort\(function\(a,b\)\{[\s\S]*?\}\);/.exec(html);
if (!m) throw new Error('RVstuRender 的 filter+sort 區塊找不到');
const filterSortSrc = m[0];

// 直接在最小假環境裡 eval 這段 filter+sort 邏輯，q/fp/fh 都設成「不過濾」
function runSort(rows) {
  const q = '', fp = '', fh = '';
  var _rvBeforeStartOnly = false, _rvStartDt = '';
  function _rvIsBeforeStart(){ return false; } // 這個測試不驗證「開始填寫前」篩選，固定關閉
  var RV_RAW = rows;
  eval(filterSortSrc);
  return data;
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

// 模擬「手動 Excel 匯入」常見順序（Excel 本身新到舊）跟
// 「Webhook 自動匯入」常見順序（新的 push 到陣列最後）混在一起，
// 排序後都應該統一變成新到舊
const rows = [
  { name: 'A', submit: '2026-12-20 10:00:00' },
  { name: 'B', submit: '2026-12-28 09:00:00' },
  { name: 'C', submit: '2026-12-25 15:00:00' },
  { name: 'D', submit: '2026-12-28 14:54:55' } // 最新
];
const sorted = runSort(rows);
assert(sorted.map(e => e.name).join(',') === 'D,B,C,A', '依填表時間從新到舊排序，不管原本陣列順序為何');

// 邊界：空陣列、submit 缺值
assert(runSort([]).length === 0, '空陣列不應該出錯');
const withMissing = runSort([
  { name: 'X', submit: '2026-12-01 00:00:00' },
  { name: 'Y', submit: '' }
]);
assert(withMissing.map(e => e.name).join(',') === 'X,Y', 'submit 缺值的排到後面，不應該讓排序噴錯');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
