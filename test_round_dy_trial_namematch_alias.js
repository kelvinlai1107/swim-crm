// Round DY：_trialDedupedByNameForSeat() 要認得「姓名比對」手動對應過的
// 學員；同時要確保這個別名機制只影響劃位試排/填單狀況一覽這種「拿座位
// 姓名查已填資料」的情境，不能污染到_trialDedupedByName()本身，否則會
// 害_rvMatchRoster()/RVformFillRender()把同一筆填表資料誤判成兩個不同
// 的人（這是2026-12-31第一版修法上線後，Kelvin實際回報的新bug：已經姓名
// 比對過的學員又跑回「待確認填表對應」、列表檢視同一個人出現兩筆、刪除
// 第1筆後第2筆也跟著消失、整個人退回未填）
//
// Kelvin原始反映：劉羽希在「續報表單填寫」已經顯示已填、換班續報(原班
// 資訊C 週二 18:40 JM)，但「劃位試排」C班18:40那個座位還是顯示「劉羽希
// （未填）」。根本原因：劉羽希問卷姓名欄位填的是「劉羽希（海螺）」，跟
// 正式生名單上的「劉羽希」不一樣，Kelvin已經在續報表單填寫用「姓名比對」
// 手動把這筆填表對應到正確座位(crm_rv_stumatch)，但劃位試排到處都是拿
// 正式生名單上的座位姓名去查已填資料，查不到就當作未填
const fs = require('fs');
const vm = require('vm');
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

function makeSandbox(){
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox._curSeason = '27S1';
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  // 上一季(26S3)正式生名單：劉羽希的座位在西屯 週二 18:40 C班 JM老師
  sandbox._rvPrevSeasonSlots = function (h) {
    if (h !== 'X') return [];
    return [
      { day: '二', time: '18:40', cls: 'C', teacher: 'JM', students: [{ name: '劉羽希' }] }
    ];
  };
  const code =
    extractFn('_rvClassLetters') + '\n' +
    extractFn('_rvBuildFormalRoster') + '\n' +
    extractFn('_rvStuMatchKey') + '\n' +
    extractFn('_rvGetStuMatch') + '\n' +
    extractFn('_rvSetStuMatch') + '\n' +
    extractFn('_trialDedupedByName') + '\n' +
    extractFn('_trialDedupedByNameForSeat') + '\n' +
    extractFn('_rvMatchRoster') + '\n';
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

// ---- 情境1：問卷姓名「劉羽希（海螺）」跟正式生名單姓名「劉羽希」不一樣，
// 但Kelvin已經用「姓名比對」手動對應過(crm_rv_stumatch)——
// _trialDedupedByNameForSeat()應該同時認得問卷原始姓名「劉羽希（海螺）」
// 跟正式生名單姓名「劉羽希」，兩個key查到的要是同一筆填表資料 ----
(function(){
  var sandbox = makeSandbox();
  sandbox.RV_RAW = [ { name:'劉羽希（海螺）', hall:'西屯', plan:'change', fallback:'', cur_cls:'C',
    change_reason:'能力升級要換班', submit:'2026-12-26 15:45:00',
    wls:[{hall:'西屯', class:'D', slots:[{rank:1, slot:'週四 09:30'}]}] } ];
  sandbox.RV_CHOICES = {};
  sandbox._rvSetStuMatch({ '劉羽希（海螺）': '二|18:40|C|JM|劉羽希' });

  var dedupPlain = sandbox._trialDedupedByName();
  var dedupSeat = sandbox._trialDedupedByNameForSeat();
  assert(dedupPlain['劉羽希（海螺）'] && dedupPlain['劉羽希（海螺）'].plan==='change',
    '_trialDedupedByName()問卷原始姓名「劉羽希（海螺）」本來就應該查得到這筆換班填表資料');
  assert(dedupSeat['劉羽希'] && dedupSeat['劉羽希'].plan==='change',
    '_trialDedupedByNameForSeat()的正式生名單姓名「劉羽希」(劃位試排座位用的名字)也應該查得到同一筆換班填表資料，不能顯示未填：' + JSON.stringify(dedupSeat['劉羽希']));
  assert(dedupSeat['劉羽希'] === dedupSeat['劉羽希（海螺）'],
    '_trialDedupedByNameForSeat()兩個key查到的應該是同一筆填表資料物件(same entry)');
})();

// ---- 情境2：沒有設定手動對應(crm_rv_stumatch是空的)時，正式生名單姓名
// 不應該被憑空補進去——只有真的手動對應過才加這個別名 ----
(function(){
  var sandbox = makeSandbox();
  sandbox.RV_RAW = [ { name:'劉羽希（海螺）', hall:'西屯', plan:'change', fallback:'', cur_cls:'C',
    change_reason:'能力升級要換班', submit:'2026-12-26 15:45:00', wls:[] } ];
  sandbox.RV_CHOICES = {};
  // 不呼叫_rvSetStuMatch，維持空的手動對應表

  var dedupSeat = sandbox._trialDedupedByNameForSeat();
  assert(dedupSeat['劉羽希（海螺）'], '問卷原始姓名還是應該查得到');
  assert(!dedupSeat['劉羽希'], '沒有手動對應時，不應該憑空多出正式生名單姓名這個key：' + JSON.stringify(dedupSeat['劉羽希']));
})();

// ---- 情境3：如果正式生名單姓名「劉羽希」本身就已經是另一筆問卷填表的
// 原始姓名(同名不同人，剛好對應目標也叫劉羽希且本人也填過表)，不應該被
// 手動對應的別名機制覆蓋掉，維持原本那一筆 ----
(function(){
  var sandbox = makeSandbox();
  sandbox.RV_RAW = [
    { name:'劉羽希（海螺）', hall:'西屯', plan:'change', fallback:'', cur_cls:'C',
      change_reason:'能力升級要換班', submit:'2026-12-26 15:45:00', wls:[] },
    { name:'劉羽希', hall:'北屯', plan:'same', fallback:'', cur_cls:'B', submit:'2026-12-20 09:00:00', wls:[] }
  ];
  sandbox.RV_CHOICES = {};
  sandbox._rvSetStuMatch({ '劉羽希（海螺）': '二|18:40|C|JM|劉羽希' });

  var dedupSeat = sandbox._trialDedupedByNameForSeat();
  assert(dedupSeat['劉羽希'] && dedupSeat['劉羽希'].hall==='北屯' && dedupSeat['劉羽希'].plan==='same',
    '正式生名單姓名key本來就已經有自己問卷填表資料的，不應該被手動對應別名覆蓋掉：' + JSON.stringify(dedupSeat['劉羽希']));
})();

// ---- 情境4(最關鍵的回歸測試)：_trialDedupedByNameForSeat()存在、而且
// 真的會回傳「劉羽希」這個別名key，不應該影響_rvMatchRoster()本身的比對
// 結果——_rvMatchRoster()只透過_trialDedupedByName()(沒有別名)取得
// dedupedByName，Object.keys()只會看到「劉羽希（海螺）」這一個key，不會
// 把「劉羽希」這個別名也當成另一筆要比對的填表資料，更不會因此把已經
// claim走的正式生名單座位又拿去配對出一個「待確認」的unresolved項目 ----
(function(){
  var sandbox = makeSandbox();
  sandbox.RV_RAW = [ { name:'劉羽希（海螺）', hall:'西屯', plan:'change', fallback:'', cur_cls:'C',
    change_reason:'能力升級要換班', submit:'2026-12-26 15:45:00', wls:[] } ];
  sandbox.RV_CHOICES = {};
  sandbox._rvSetStuMatch({ '劉羽希（海螺）': '二|18:40|C|JM|劉羽希' });

  // 呼叫_trialDedupedByNameForSeat()，確保它的別名key真的已經算出來過
  // (模擬劃位試排渲染時會呼叫這個函式)，接著再檢查_rvMatchRoster()的結果
  sandbox._trialDedupedByNameForSeat();
  var m = sandbox._rvMatchRoster();
  assert(Object.keys(m.matchedByName).length === 1,
    '_rvMatchRoster()的matchedByName應該只有1筆(問卷原始姓名「劉羽希（海螺）」)，不應該因為_trialDedupedByNameForSeat()的別名多出第2筆：' + JSON.stringify(Object.keys(m.matchedByName)));
  assert(m.matchedByName['劉羽希（海螺）'] && m.matchedByName['劉羽希（海螺）'].name==='劉羽希',
    '「劉羽希（海螺）」應該正確比對到正式生名單的「劉羽希」這個座位');
  assert(!m.matchedByName['劉羽希'],
    'matchedByName不應該出現「劉羽希」這個key(那是_trialDedupedByNameForSeat()的別名，不是問卷原始姓名)：' + JSON.stringify(Object.keys(m.matchedByName)));
  assert(m.unresolved.length === 0,
    '劉羽希已經透過姓名比對成功對應，不應該出現在unresolved(待確認)清單裡，實際：' + JSON.stringify(m.unresolved.map(function(u){return u.name;})));
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
