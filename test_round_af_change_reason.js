// Round AF：Excel 匯入（RVhandleUpload）要把 G/H 欄（換班原因「我是因為...
// Because....」）一併擷取成 change_reason，跟現有 E/F 欄（方案選擇）用的是
// 同一種「西屯/北屯分流題，兩欄相加取有值的那個」手法
const fs = require('fs');
const html = fs.readFileSync(__dirname + '/index.html', 'utf8');

const m = /rows\.slice\(1\)\.forEach\(function\(r\)\{[\s\S]*?newRaw\.push\(\{[\s\S]*?\}\);\s*\}\);/.exec(html);
if (!m) throw new Error('RVhandleUpload 的列對應區塊找不到');
const rowMapSrc = m[0];

function runRowMap(rows) {
  var WL_COLS={12:["西屯","親子A"],13:["北屯","親子A"],14:["西屯","親子B"],15:["北屯","親子B"],
    16:["西屯","幼兒C"],17:["北屯","幼兒C"],18:["西屯","幼兒D"],19:["北屯","幼兒D"],
    20:["西屯","兒童E"],21:["北屯","兒童E"],22:["西屯","兒童F"],23:["北屯","兒童F"]};
  function normSlot(s){s=(s||"").toString().trim();var m=s.match(/^(週[二三四五六])\s*(\d{1,2}):(\d{2})/);return m?m[1]+" "+m[2].padStart(2,"0")+":"+m[3]:s;}
  function parseSlots(text){if(!text)return[];var slots=[];text.toString().split("\n").forEach(function(line){var m=line.trim().match(/^(\d+)[.\s]+(.+)/);if(m)slots.push({rank:parseInt(m[1]),slot:normSlot(m[2].trim())});});return slots;}
  var newRaw=[];
  var rowsArr = [null].concat(rows); // 補一個假的標題列，因為原始碼是 rows.slice(1)
  eval(rowMapSrc.replace('rows.slice(1)', 'rowsArr.slice(1)'));
  return newRaw;
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

// 西屯學員：換班原因填在 G 欄（索引6），H 欄（索引7）空白
var r1 = [];
r1[0] = '王小明'; r1[1] = '我是【西屯館】學員'; r1[2] = '幼兒游泳C'; r1[4] = '我要續報，但要【換班級時段】'; r1[5] = '';
r1[6] = '能力升級要換班 I need to change...'; r1[7] = '';
r1[24] = ''; r1[27] = '2026-12-01 10:00:00';
var out1 = runRowMap([r1]);
assert(out1.length === 1, '西屯換班測資應該產生一筆');
assert(out1[0].change_reason === '能力升級要換班 I need to change...', '西屯學員的換班原因要從 G 欄(索引6)取出：' + JSON.stringify(out1[0].change_reason));

// 北屯學員：換班原因填在 H 欄（索引7），G 欄（索引6）空白
var r2 = [];
r2[0] = '陳小華'; r2[1] = '我是【北屯館】學員'; r2[2] = '兒童游泳E'; r2[4] = ''; r2[5] = '我要續報，但要【換班級時段】';
r2[6] = ''; r2[7] = '單純原本時間無法安排';
r2[24] = ''; r2[27] = '2026-12-02 11:00:00';
var out2 = runRowMap([r2]);
assert(out2.length === 1, '北屯換班測資應該產生一筆');
assert(out2[0].change_reason === '單純原本時間無法安排', '北屯學員的換班原因要從 H 欄(索引7)取出：' + JSON.stringify(out2[0].change_reason));

// 原班續報（不換班）：G/H 兩欄都沒有值，change_reason 應該是空字串
var r3 = [];
r3[0] = '林小美'; r3[1] = '我是【西屯館】學員'; r3[2] = '親子游泳A'; r3[4] = '我要續報，一樣【原班級時段】'; r3[5] = '';
r3[6] = ''; r3[7] = '';
r3[24] = ''; r3[27] = '2026-12-03 09:00:00';
var out3 = runRowMap([r3]);
assert(out3[0].change_reason === '', '原班續報沒有換班原因時應該是空字串，不是 undefined 或 null');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
