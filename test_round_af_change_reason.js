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

// 北屯學員：換班原因填在 H 欄（索引7），G 欄（索引6）空白；目前上課班別
// 填在 D 欄（索引3，不是 C 欄索引2）——這是 2026-12-28 比對 Kelvin 實際
// 匯出的 2027 春季班 Excel 才發現的：北屯學員的「目前正在上課的課程類別」
// 答案在 D 欄，C 欄是西屯分支專用、北屯學員那一格一定是空的
var r2 = [];
r2[0] = '陳小華'; r2[1] = '我是【北屯館】學員'; r2[3] = '兒童游泳E．F'; r2[4] = ''; r2[5] = '我要續報，但要【換班級時段】';
r2[6] = ''; r2[7] = '單純原本時間無法安排';
r2[24] = ''; r2[27] = '2026-12-02 11:00:00';
var out2 = runRowMap([r2]);
assert(out2.length === 1, '北屯換班測資應該產生一筆');
assert(out2[0].change_reason === '單純原本時間無法安排', '北屯學員的換班原因要從 H 欄(索引7)取出：' + JSON.stringify(out2[0].change_reason));
assert(out2[0].cur_cls === '兒童E/F', '北屯學員的目前班別要從 D 欄(索引3)取出並清洗，不能因為只讀 C 欄而變成空字串：' + JSON.stringify(out2[0].cur_cls));

// 西屯學員的目前班別仍然要能從 C 欄(索引2)正確取出（確認修法沒有讓西屯這邊
// 壞掉）
var r2b = [];
r2b[0] = '王大同'; r2b[1] = '我是【西屯館】學員'; r2b[2] = '親子游泳A．B'; r2b[4] = '我要續報，一樣【原班級時段】'; r2b[5] = '';
r2b[24] = ''; r2b[27] = '2026-12-02 12:00:00';
var out2b = runRowMap([r2b]);
assert(out2b[0].cur_cls === '親子A/B', '西屯學員的目前班別應該仍然從 C 欄(索引2)正確取出：' + JSON.stringify(out2b[0].cur_cls));

// 不續報：AA 欄（索引26）「先休息原因或想給老師的話」要擷取成 rest_reason，
// 不分館別、單一欄位
var r5 = [];
r5[0] = '李休息'; r5[1] = '我是【西屯館】學員'; r5[2] = '親子游泳A．B'; r5[4] = '我們接下來想先休息，暫不續報';
r5[26] = '媽媽身體休養一季，下季再繼續上課'; r5[27] = '2026-12-05 09:00:00';
var out5 = runRowMap([r5]);
assert(out5[0].plan === 'rest', '方案應該判斷成不續報');
assert(out5[0].rest_reason === '媽媽身體休養一季，下季再繼續上課', '不續報原因要從 AA 欄(索引26)取出：' + JSON.stringify(out5[0].rest_reason));

// 非不續報的人，rest_reason 應該是空字串，不是 undefined
assert(out2[0].rest_reason === '', '非不續報的人 rest_reason 應該是空字串：' + JSON.stringify(out2[0].rest_reason));

// 原班續報（不換班）：G/H 兩欄都沒有值，change_reason 應該是空字串
var r3 = [];
r3[0] = '林小美'; r3[1] = '我是【西屯館】學員'; r3[2] = '親子游泳A'; r3[4] = '我要續報，一樣【原班級時段】'; r3[5] = '';
r3[6] = ''; r3[7] = '';
r3[24] = ''; r3[27] = '2026-12-03 09:00:00';
var out3 = runRowMap([r3]);
assert(out3[0].change_reason === '', '原班續報沒有換班原因時應該是空字串，不是 undefined 或 null');

// ---- 2026-12-29更正：上一版在這裡誤以為 Y/Z 欄（索引24/25）「若以上
// 時段皆未候補成功」跟 C/D、E/F、G/H 欄一樣是西屯/北屯分流題，把兩欄相
// 加——比對Kelvin實際上傳的27S1 Excel才發現這是誤判：Z欄的表頭根本是完全
// 不相干的另一題「重要須知」，幾乎每個人都會有固定罐頭文字（其中剛好包含
// 「原時段」三個字），結果兩欄相加後，每一筆不管實際選什麼，fbRaw都一定
// 含有「原時段」，全部被誤判成「回到原時段」——這才是Kelvin反映「選請老師
// 協助幫忙的都被讀成回到原班時段」的真正原因。這一題其實從頭到尾就只有
// Y 欄一欄，不分西屯/北屯，是C/D、E/F、G/H那幾題分流題的例外，改回只讀
// Y 欄（r[24]）
//
// 另外，選「想請老師協助幫忙」時，問卷允許直接在選項文字後面接自己想說
// 的話（用"-"分隔，不是存在AA欄），這段話之前完全沒被解析出來，造成
// Kelvin反映「選老師幫忙後，文字編輯的內容都沒有進來」，這裡也一併測試
// ----

// 西屯學員：選「想請老師協助幫忙」，用的是問卷實際的固定選項文字（含
// "協助"兩個字——這是上一版fixture沒對齊實際文字、才會誤判成功的地方）
var r6 = [];
r6[0] = '吳小弟'; r6[1] = '我是【西屯館】學員'; r6[2] = '親子游泳A'; r6[4] = '我要續報，但要【換班級時段】'; r6[5] = '';
r6[6] = '能力升級要換班'; r6[7] = '';
r6[24] = '想請老師協助幫忙   I’d like some help from the staff.'; r6[27] = '2026-12-06 09:00:00';
var out6 = runRowMap([r6]);
assert(out6[0].fallback === '請老師幫忙', '西屯學員選「想請老師協助幫忙」要正確判斷出來：' + JSON.stringify(out6[0].fallback));
assert(out6[0].rest_reason === '', '選項文字後面沒有接自己填的話時，rest_reason應該是空字串：' + JSON.stringify(out6[0].rest_reason));

// 北屯學員：選「想請老師協助幫忙」，而且後面接了自己想跟老師說的話，這段
// 話要被解析出來、放進rest_reason（跟編輯填表資料modal「給老師的話」欄位
// 共用同一個欄位）
var r7 = [];
r7[0] = '林小弟'; r7[1] = '我是【北屯館】學員'; r7[3] = '幼兒游泳C'; r7[4] = ''; r7[5] = '我要續報，但要【換班級時段】';
r7[6] = ''; r7[7] = '年紀超過需要升班';
r7[24] = '想請老師協助幫忙   I’d like some help from the staff.-再麻煩告訴我，我再喬時間，謝謝';
r7[27] = '2026-12-07 09:00:00';
var out7 = runRowMap([r7]);
assert(out7[0].fallback === '請老師幫忙', '北屯學員選「想請老師協助幫忙」要正確判斷出來：' + JSON.stringify(out7[0].fallback));
assert(out7[0].rest_reason === '再麻煩告訴我，我再喬時間，謝謝',
  '選「想請老師協助幫忙」後面接的補充說明要被解析進rest_reason：' + JSON.stringify(out7[0].rest_reason));

// 北屯學員選「回到原時段」「無法續報」也要正確判斷（Y欄本身就不分館別，
// 不需要再看C/D是西屯還北屯）
var r8 = [];
r8[0] = '張小妹'; r8[1] = '我是【北屯館】學員'; r8[3] = '幼兒游泳D'; r8[4] = ''; r8[5] = '我要續報，但要【換班級時段】';
r8[24] = '回到原時段 For the fall term, I would like to return to my original class and time slot.';
r8[27] = '2026-12-08 09:00:00';
var out8 = runRowMap([r8]);
assert(out8[0].fallback === '回到原時段', '北屯學員選「回到原時段」要正確判斷出來：' + JSON.stringify(out8[0].fallback));

var r9 = [];
r9[0] = '陳小弟'; r9[1] = '我是【北屯館】學員'; r9[3] = '幼兒游泳D'; r9[4] = ''; r9[5] = '我要續報，但要【換班級時段】';
r9[24] = '沒辦法續報 We won’t be able to re-enroll for the upcoming term.';
r9[27] = '2026-12-09 09:00:00';
var out9 = runRowMap([r9]);
assert(out9[0].fallback === '無法續報', '選「無法續報」要正確判斷出來：' + JSON.stringify(out9[0].fallback));

// 迴歸測試：Z 欄（索引25，「重要須知」確認勾選，不相干的另一題）就算剛好
// 含有「原時段」這種固定罐頭文字，也絕對不能影響到 fallback 的判斷——這就
// 是上一版的bug，Z欄完全不應該被讀取
var r10 = [];
r10[0] = '黃小華'; r10[1] = '我是【西屯館】學員'; r10[2] = '親子游泳B'; r10[4] = '我要續報，但要【換班級時段】'; r10[5] = '';
r10[6] = '單純原本時間無法安排'; r10[7] = '';
r10[24] = '想請老師協助幫忙   I’d like some help from the staff.';
r10[25] = '原時段或更換時段/班級，老師都有可能會異動（依照公司人力安排與課程調整）以上均已確認並了解';
r10[27] = '2026-12-10 09:00:00';
var out10 = runRowMap([r10]);
assert(out10[0].fallback === '請老師幫忙',
  'Z欄的罐頭文字含有「原時段」，絕對不能把選「請老師協助幫忙」的人誤判成「回到原時段」：' + JSON.stringify(out10[0].fallback));

// 西屯學員原本就正常運作的情況（r1）要確認沒有被這次修改弄壞
assert(out1[0].fallback === undefined || out1[0].fallback === '', '西屯換班測資(r1)沒有填後備方案，fallback應該是空字串：' + JSON.stringify(out1[0].fallback));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
