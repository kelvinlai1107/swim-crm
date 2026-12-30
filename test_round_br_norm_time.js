// Round BR：Kelvin反映西屯陳星澈換館到北屯週二0930/1030的候補志願，
// 續報表單填寫看得到資料，但北屯的劃位試排候補欄位沒有出現。追出來是
// 候補志願時段輸入框是自由文字(placeholder="HH:MM")，沒有驗證格式，
// 手動輸入換館候補志願時打成"0930"/"1030"（沒有冒號），跟劃位試排班表
// 本身的時段字串"09:30"/"10:30"做精準比對時完全對不上，候補名單永遠
// 找不到這個人。這裡測試新增的_rvNormTimeHHMM()正規化函式，以及
// _rvEditRowSet/RVstuEditSave兩個套用點。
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

const sandbox = {};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(extractFn('_rvNormTimeHHMM'), sandbox);

// ---- _rvNormTimeHHMM()：各種手動輸入格式都要能轉成標準"HH:MM" ----
assert(sandbox._rvNormTimeHHMM('09:30') === '09:30', '"09:30"(已經是標準格式)應該維持不變');
assert(sandbox._rvNormTimeHHMM('9:30') === '09:30', '"9:30"(小時沒有補0)應該補成"09:30"');
assert(sandbox._rvNormTimeHHMM('0930') === '09:30', '"0930"(沒有冒號，4碼)應該補成"09:30"，這是陳星澈實際發生的情況');
assert(sandbox._rvNormTimeHHMM('1030') === '10:30', '"1030"(沒有冒號，4碼)應該補成"10:30"');
assert(sandbox._rvNormTimeHHMM('930') === '09:30', '"930"(沒有冒號，3碼)應該補成"09:30"');
assert(sandbox._rvNormTimeHHMM('') === '', '空字串應該維持空字串');
assert(sandbox._rvNormTimeHHMM('  0930  ') === '09:30', '前後有空白應該先trim再轉換');
assert(sandbox._rvNormTimeHHMM('下午三點') === '下午三點', '無法辨識的格式應該維持原樣，不強行處理避免資料被改壞');

// ---- _rvEditRowSet()：使用者在候補志願列輸入時段時，即時正規化 ----
(function(){
  const sandbox2 = {};
  sandbox2.window = sandbox2;
  vm.createContext(sandbox2);
  vm.runInContext(extractFn('_rvNormTimeHHMM') + '\n' + extractFn('_rvEditRowSet'), sandbox2);
  sandbox2.window._rvEditRows = [{ hall: '北屯', cls: '親子A', day: '二', time: '', rank: 1 }];
  sandbox2._rvEditRowSet(0, 'time', '0930');
  assert(sandbox2.window._rvEditRows[0].time === '09:30', '_rvEditRowSet設定時段時應該即時正規化，"0930"應該變成"09:30"，實際：' + sandbox2.window._rvEditRows[0].time);
})();

// ---- RVstuEditSave()：就算使用者沒有動過時段欄位（舊資料本來就是沒冒號
//      的格式），重新存檔也要能把它修正過來，不用額外寫資料轉換腳本 ----
(function(){
  const sandbox3 = {};
  sandbox3.window = sandbox3;
  sandbox3.alert = function(){};
  const store = {};
  sandbox3.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox3.RV_EDIT_HALL_OPTS = ['西屯','北屯'];
  sandbox3.RV_EDIT_CLASS_OPTS = ['親子A','親子B','幼兒C','幼兒D','兒童E','兒童F'];
  sandbox3.RV_EDIT_DAY_OPTS = ['二','三','四','五','六'];
  sandbox3.RV_MATCH_NONE_LABEL = '查無此人';
  sandbox3._rvMatchRoster = function(){ return { roster: [], matchedByName: {} }; };
  sandbox3._rvGetStuMatch = function(){ return {}; };
  sandbox3._rvSetStuMatch = function(){};
  sandbox3._rvShortReason = function(t){ return t; };

  var modalEl = { innerHTML:'', classList:{ add:function(){}, remove:function(){} } };
  var valueStore = {};
  sandbox3.document = {
    getElementById: function(id){
      if(id === 'rv-edit-modal') return modalEl;
      var marker = 'id="'+id+'"';
      if(modalEl.innerHTML.indexOf(marker) < 0) return null;
      if(!valueStore[id]) valueStore[id] = { value:'', checked:false };
      return valueStore[id];
    },
    createElement: function(){ return { style:{}, dataset:{} }; },
    body: { appendChild: function(){} }
  };

  vm.createContext(sandbox3);
  vm.runInContext(
    extractFn('_rvNormTimeHHMM') + '\n' +
    extractFn('_rvEditOpenCommon') + '\n' +
    extractFn('RVstuEditRender') + '\n' +
    extractFn('_rvEditSetPlan') + '\n' +
    extractFn('_rvEditSetFallback') + '\n' +
    extractFn('RVstuEditSave'),
    sandbox3
  );
  ['_rvSaveRaw','RVrebuildDups','RVbuildWL','RVstuRender','RVstuMatchRender','RVrender','RVrenderDups','RVformFillRender','RVtrialRender'].forEach(function(fn){ sandbox3[fn]=function(){}; });

  // 陳星澈的情境：西屯學員，已經存了一筆換館到北屯親子A、時段"0930"跟
  // "1030"（都沒冒號）的候補志願——重新開啟編輯視窗，什麼欄位都不改，
  // 直接按儲存，存檔後這兩個時段應該被修正成有冒號的標準格式
  var e = { name:'陳星澈', hall:'西屯', plan:'change', submit:'2026-12-29 20:35:00',
    fallback:'回原班', cur_cls:'A', change_reason:'其他', rest_reason:'', special_note:'',
    wls:[{ hall:'北屯', class:'親子A', slots:[{rank:1,slot:'週二 0930'},{rank:2,slot:'週二 1030'}] }] };
  valueStore = {};
  sandbox3._rvEditOpenCommon(e, false);
  sandbox3.RVstuEditSave();

  assert(e.wls.length === 1, '存檔後應該還是只有一組候補志願(北屯親子A)');
  var slots = e.wls[0].slots.map(function(s){ return s.slot; });
  assert(slots.indexOf('週二 09:30') >= 0, '存檔後"週二 0930"應該被修正成"週二 09:30"，實際：' + slots.join('、'));
  assert(slots.indexOf('週二 10:30') >= 0, '存檔後"週二 1030"應該被修正成"週二 10:30"，實際：' + slots.join('、'));
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
