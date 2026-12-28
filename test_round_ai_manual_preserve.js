// Round AI：重新上傳 Excel（更新問卷資料）時，不能把「續報表單填寫」裡
// 代填建立的手動紀錄（source==='manual'）默默蓋掉——Excel 匯入本來是整批
// 重建 RV_RAW，但手動紀錄從來不會出現在 SurveyCake 匯出的 Excel 裡，整批
// 重建就會把它們弄丟。這裡驗證：重新匯入後手動紀錄還在；如果那個人後來
// 自己也填了問卷，兩筆會變成「重複填單」而不是互相覆蓋或消失；已經被刪除
// 過（tombstone）的手動紀錄不會被救回來。
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

const m = /rows\.slice\(1\)\.forEach\(function\(r\)\{[\s\S]*?RV_RAW=newRaw; RV_DUPS=newDups; RV_CHOICES=\{\};/.exec(html);
if (!m) throw new Error('RVhandleUpload 的匯入核心區塊找不到');
const src = m[0];

function runUpload(rows, existingRaw, tombstones) {
  var WL_COLS={12:["西屯","親子A"],13:["北屯","親子A"],14:["西屯","親子B"],15:["北屯","親子B"],
    16:["西屯","幼兒C"],17:["北屯","幼兒C"],18:["西屯","幼兒D"],19:["北屯","幼兒D"],
    20:["西屯","兒童E"],21:["北屯","兒童E"],22:["西屯","兒童F"],23:["北屯","兒童F"]};
  function normSlot(s){s=(s||"").toString().trim();var mm=s.match(/^(週[二三四五六])\s*(\d{1,2}):(\d{2})/);return mm?mm[1]+" "+mm[2].padStart(2,"0")+":"+mm[3]:s;}
  function parseSlots(text){if(!text)return[];var slots=[];text.toString().split("\n").forEach(function(line){var mm=line.trim().match(/^(\d+)[.\s]+(.+)/);if(mm)slots.push({rank:parseInt(mm[1]),slot:normSlot(mm[2].trim())});});return slots;}
  var newRaw=[];
  var rowsArr = [null].concat(rows);
  var RV_RAW = existingRaw || [];
  var RV_DUPS, RV_CHOICES;
  var _curSeason = '27S1';
  function _rvEntryKey(e){ return e.name + '\u0001' + e.submit; }
  function _rvGetTombstones(){ return tombstones || {}; }
  eval(src.replace('rows.slice(1)', 'rowsArr.slice(1)'));
  return { RV_RAW: RV_RAW, RV_DUPS: RV_DUPS };
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

// ---- 既有一筆手動代填紀錄（林代填），Excel 裡沒有這個人；重新匯入後手動
// 紀錄應該還在，不能被整批重建蓋掉 ----
var existing = [
  { name: '林代填', hall: '西屯', plan: 'same', submit: '2026-12-28 15:00:00', fallback: '', cur_cls: 'A', change_reason: '', rest_reason: '', wls: [], source: 'manual', proxy_teacher: false }
];
var r1 = [];
r1[0] = '王小明'; r1[1] = '我是【西屯館】學員'; r1[2] = '親子游泳A'; r1[4] = '我要續報，一樣【原班級時段】';
r1[27] = '2026-12-28 10:00:00';
var result1 = runUpload([r1], existing, {});
var names1 = result1.RV_RAW.map(function(e){ return e.name; });
assert(names1.indexOf('林代填') >= 0, '重新匯入 Excel 後，手動代填的紀錄（林代填）不應該消失：' + JSON.stringify(names1));
assert(names1.indexOf('王小明') >= 0, 'Excel 裡真正的回覆（王小明）也要正常匯入');

// ---- 手動代填之後，這個人自己也真的填了問卷（同名字出現在新 Excel
// 裡）：兩筆應該變成「重複填單」讓 Kelvin 自己選，不能互相覆蓋或消失 ----
var existing2 = [
  { name: '陳小美', hall: '西屯', plan: 'same', submit: '2026-12-20 09:00:00', fallback: '', cur_cls: 'B', change_reason: '', rest_reason: '', wls: [], source: 'manual', proxy_teacher: false }
];
var r2 = [];
r2[0] = '陳小美'; r2[1] = '我是【西屯館】學員'; r2[2] = '幼兒游泳C'; r2[4] = '我要續報，一樣【原班級時段】';
r2[27] = '2026-12-29 08:30:00'; // 家長本人後來才填，時間比代填的晚
var result2 = runUpload([r2], existing2, {});
var chenEntries = result2.RV_RAW.filter(function(e){ return e.name === '陳小美'; });
assert(chenEntries.length === 2, '代填之後家長自己也填了，應該變成兩筆（讓重複填單去判斷），不是互相覆蓋成一筆：目前有 ' + chenEntries.length + ' 筆');
assert(result2.RV_DUPS.some(function(d){ return d.name === '陳小美'; }), '陳小美應該出現在重複填單清單裡');

// ---- 已經被刪除過(tombstone)的手動紀錄，不應該因為重新匯入又被救回來 ----
var existing3 = [
  { name: '已刪除代填', hall: '西屯', plan: 'same', submit: '2026-12-28 16:00:00', fallback: '', cur_cls: '', change_reason: '', rest_reason: '', wls: [], source: 'manual', proxy_teacher: false }
];
function entryKeyOf(e){ return e.name + '\u0001' + e.submit; }
var tomb3 = {}; tomb3[entryKeyOf(existing3[0])] = { at: Date.now(), by: 'kelvin' };
var r3 = [];
r3[0] = '張三'; r3[1] = '我是【西屯館】學員'; r3[2] = '親子游泳A'; r3[4] = '我要續報，一樣【原班級時段】';
r3[27] = '2026-12-28 11:00:00';
var result3 = runUpload([r3], existing3, tomb3);
var names3 = result3.RV_RAW.map(function(e){ return e.name; });
assert(names3.indexOf('已刪除代填') < 0, '已經刪除過的手動代填紀錄，重新匯入 Excel 不應該又跑回來：' + JSON.stringify(names3));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
