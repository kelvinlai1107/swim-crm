// Round DY：_trialDedupedByName() 要認得「姓名比對」手動對應過的學員
//
// Kelvin反映：劉羽希在「續報表單填寫」已經顯示已填、換班續報(原班資訊
// C 週二 18:40 JM)，但「劃位試排」C班18:40那個座位還是顯示「劉羽希
// （未填）」。根本原因：劉羽希問卷姓名欄位填的是「劉羽希（海螺）」，跟
// 正式生名單上的「劉羽希」不一樣，Kelvin已經在續報表單填寫用「姓名比對」
// 手動把這筆填表對應到正確座位(crm_rv_stumatch)，但_trialDedupedByName()
// 回傳的dedupedByName只用問卷原始姓名當key，劃位試排到處都是拿正式生
// 名單上的座位姓名去查，查不到就當作未填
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
    extractFn('_trialDedupedByName') + '\n';
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

// ---- 情境1：問卷姓名「劉羽希（海螺）」跟正式生名單姓名「劉羽希」不一樣，
// 但Kelvin已經用「姓名比對」手動對應過(crm_rv_stumatch)——dedupedByName
// 應該同時認得問卷原始姓名「劉羽希（海螺）」跟正式生名單姓名「劉羽希」，
// 兩個key查到的要是同一筆填表資料 ----
(function(){
  var sandbox = makeSandbox();
  sandbox.RV_RAW = [ { name:'劉羽希（海螺）', hall:'西屯', plan:'change', fallback:'', cur_cls:'C',
    change_reason:'能力升級要換班', submit:'2026-12-26 15:45:00',
    wls:[{hall:'西屯', class:'D', slots:[{rank:1, slot:'週四 09:30'}]}] } ];
  sandbox.RV_CHOICES = {};
  sandbox._rvSetStuMatch({ '劉羽希（海螺）': '二|18:40|C|JM|劉羽希' });

  var dedup = sandbox._trialDedupedByName();
  assert(dedup['劉羽希（海螺）'] && dedup['劉羽希（海螺）'].plan==='change',
    '問卷原始姓名「劉羽希（海螺）」本來就應該查得到這筆換班填表資料');
  assert(dedup['劉羽希'] && dedup['劉羽希'].plan==='change',
    '正式生名單姓名「劉羽希」(劃位試排座位用的名字)也應該查得到同一筆換班填表資料，不能顯示未填：' + JSON.stringify(dedup['劉羽希']));
  assert(dedup['劉羽希'] === dedup['劉羽希（海螺）'],
    '兩個key查到的應該是同一筆填表資料物件(same entry)');
})();

// ---- 情境2：沒有設定手動對應(crm_rv_stumatch是空的)時，正式生名單姓名
// 不應該被憑空補進去——只有真的手動對應過才加這個別名 ----
(function(){
  var sandbox = makeSandbox();
  sandbox.RV_RAW = [ { name:'劉羽希（海螺）', hall:'西屯', plan:'change', fallback:'', cur_cls:'C',
    change_reason:'能力升級要換班', submit:'2026-12-26 15:45:00', wls:[] } ];
  sandbox.RV_CHOICES = {};
  // 不呼叫_rvSetStuMatch，維持空的手動對應表

  var dedup = sandbox._trialDedupedByName();
  assert(dedup['劉羽希（海螺）'], '問卷原始姓名還是應該查得到');
  assert(!dedup['劉羽希'], '沒有手動對應時，不應該憑空多出正式生名單姓名這個key：' + JSON.stringify(dedup['劉羽希']));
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

  var dedup = sandbox._trialDedupedByName();
  assert(dedup['劉羽希'] && dedup['劉羽希'].hall==='北屯' && dedup['劉羽希'].plan==='same',
    '正式生名單姓名key本來就已經有自己問卷填表資料的，不應該被手動對應別名覆蓋掉：' + JSON.stringify(dedup['劉羽希']));
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
