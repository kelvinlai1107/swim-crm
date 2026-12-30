// Round BQ：(1) 編輯填表資料存檔後立刻強制同步到SharePoint雲端，修正
// Kelvin反映「填寫換館候補志願後，重新整理頁面，剛填的志願不見了」——
// 根本原因是localStorage寫入後debounce 2.5秒才推送雲端，若存檔後很快
// 重新整理，頁面載入時_spPull(false)會先用雲端（還沒收到這次存檔）的
// 舊資料蓋掉本機。(2) 填表狀態欄位，有填寫換館候補志願(候補志願館別跟
// 本人原本館別不同)時要加上「換館」標籤。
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

// ======== Part 1：RVstuEditSave存檔後要立刻強制同步（不等debounce）========
(function(){
  const sandbox = {};
  sandbox.window = sandbox;
  function vmRun(code) { vm.createContext(sandbox); vm.runInContext(code, sandbox); }

  sandbox.RV_EDIT_HALL_OPTS = ['西屯','北屯'];
  sandbox.RV_EDIT_CLASS_OPTS = ['親子A','親子B','幼兒C','幼兒D','兒童E','兒童F'];
  sandbox.RV_EDIT_DAY_OPTS = ['二','三','四','五','六'];
  sandbox.RV_MATCH_NONE_LABEL = '查無此人';
  sandbox._rvMatchRoster = function(){ return { roster: [], matchedByName: {} }; };
  sandbox._rvGetStuMatch = function(){ return {}; };
  sandbox._rvSetStuMatch = function(){};

  var modalEl = { innerHTML:'', classList:{ add:function(){}, remove:function(){} } };
  var valueStore = {};
  sandbox.document = {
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

  vmRun(extractFn('_rvShortReason'));
  vmRun(extractFn('RVstuEditRender'));
  vmRun(extractFn('_rvEditSetPlan'));
  vmRun(extractFn('_rvEditSetFallback'));
  vmRun(extractFn('RVstuEditSave'));
  ['_rvSaveRaw','RVrebuildDups','RVbuildWL','RVstuRender','RVstuMatchRender','RVrender','RVrenderDups','RVformFillRender','RVtrialRender'].forEach(function(fn){ sandbox[fn]=function(){}; });

  function openEntry(e){
    valueStore = {};
    sandbox.window._rvEditEntry = e;
    sandbox.window._rvEditIsNew = false;
    sandbox.window._rvEditRows = [];
    sandbox.RVstuEditRender();
  }
  function setVal(id, v){ sandbox.document.getElementById(id); valueStore[id] = valueStore[id] || {}; valueStore[id].value = v; }

  var e1 = { name:'小明', hall:'西屯', plan:'same', submit:'2026-12-26 13:00',
    fallback:'', cur_cls:'親子A', change_reason:'', rest_reason:'', special_note:'', wls:[] };

  // ---- window._spForceSync沒有定義時（尚未連上SharePoint同步模組），
  //      存檔不應該因此報錯 ----
  openEntry(e1);
  var threw = false;
  try { sandbox.RVstuEditSave(); } catch(ex) { threw = true; }
  assert(!threw, 'window._spForceSync未定義時，存檔不應該報錯');

  // ---- window._spForceSync有定義時，存檔應該立刻呼叫它（不等2.5秒debounce）----
  var forceSyncCalls = 0;
  sandbox.window._spForceSync = function(){ forceSyncCalls++; };
  openEntry(e1);
  sandbox.RVstuEditSave();
  assert(forceSyncCalls === 1, '編輯填表資料存檔後應該立刻呼叫window._spForceSync()強制同步，實際呼叫次數：' + forceSyncCalls);
})();

// ======== Part 2：填表狀態欄位——有換館候補志願時要標註「換館」========
(function(){
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.alert = (m) => { sandbox._lastAlert = m; };
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox._curSeason = '27S1';
  sandbox.CLS_TC = {};
  sandbox._rvPrevSeasonSeat = function(h){ return []; };
  sandbox.HCL = { '西屯': 't-bl', '北屯': 't-pu' };
  sandbox.RV_MATCH_NONE_LABEL = '（查無此人）';
  sandbox.RV_EDIT_HALL_OPTS = ['西屯', '北屯'];
  sandbox.RV_EDIT_CLASS_OPTS = ['親子A', '親子B', '幼兒C', '幼兒D', '兒童E', '兒童F'];
  sandbox.RV_EDIT_DAY_OPTS = ['二', '三', '四', '五', '六'];
  sandbox.RV_CHOICES = {};

  // 西屯：小明(換班，候補志願有一筆是北屯=換館)、小美(換班，候補志願都在西屯=一般換班)
  sandbox._rvPrevSeasonSlots = function (h) {
    if (h === 'X') {
      return [
        { day: '二', time: '09:30', cls: 'A', teacher: 'CP', students: [{ name: '小明' }] },
        { day: '三', time: '15:00', cls: 'B', teacher: '小美老師', students: [{ name: '小美' }] }
      ];
    }
    return [];
  };

  sandbox.RV_RAW = [
    { name: '小明', hall: '西屯', plan: 'change', fallback: '', cur_cls: 'A', submit: '2026-12-20 10:00:00',
      change_reason: '其他', wls: [{ hall: '北屯', class: '親子B', slots: [{ rank: 1, slot: '週六 11:20' }] }] },
    { name: '小美', hall: '西屯', plan: 'change', fallback: '', cur_cls: 'B', submit: '2026-12-20 10:05:00',
      change_reason: '能力升級要換班', wls: [{ hall: '西屯', class: '親子B', slots: [{ rank: 1, slot: '週六 11:20' }] }] }
  ];

  const elements = {
    'rv-form-hall': { value: '' },
    'rv-form-status': { value: '' },
    'rv-form-q': { value: '' },
    'rv-plan': { value: '', style: {} },
    'rv-plan-reason': { value: '', style: {} },
    'rv-followup-status': { value: '', style: {} },
    'rv-form-stats': { innerHTML: '' },
    'rv-form-body': { innerHTML: '' },
    'rv-form-th-wl': { textContent: '' },
    'rv-form-th-fb': { textContent: '' },
    'rv-form-th-submit': { textContent: '' }
  };
  sandbox.document = {
    getElementById: (id) => elements[id],
    createElement: () => ({ classList: { add(){}, remove(){} }, style: {} }),
    body: { appendChild: () => {} }
  };

  const code =
    extractFn('_rvClassLetters') + '\n' +
    extractFn('_rvBuildFormalRoster') + '\n' +
    extractFn('_rvHistTagsHtml') + '\n' +
    extractFn('_trialDedupedByName') + '\n' +
    extractFn('_rvStuMatchKey') + '\n' +
    extractFn('_rvGetStuMatch') + '\n' +
    extractFn('_rvSetStuMatch') + '\n' +
    extractFn('_rvMatchRoster') + '\n' +
    extractFn('_rvStuStats') + '\n' +
    extractFn('_rvShortReason') + '\n' +
    extractFn('RVformFillRender') + '\n' +
    extractFn('RVgetRawEntry') + '\n' +
    extractFn('_rvEntryKey') + '\n' +
    extractFn('_rvTombstoneKey') + '\n' +
    extractFn('_rvGetTombstones') + '\n' +
    extractFn('_rvFollowupKey') + '\n' +
    extractFn('_rvGetFollowups') + '\n' +
    extractFn('_rvGetFollowupList') + '\n' +
    extractFn('_rvLatestFollowup') + '\n' +
    extractFn('_rvFmtDeletedAt') + '\n';

  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  ['RVstuMatchRender', '_rvGetEarlyRejected'].forEach(function(fn){ sandbox[fn] = undefined; });

  sandbox.RVformFillRender();
  var body = elements['rv-form-body'].innerHTML;
  var mingRowIdx = body.indexOf('小明');
  var meiRowIdx = body.indexOf('小美');
  assert(mingRowIdx >= 0 && meiRowIdx >= 0, '小明、小美都要出現在表格裡');
  var mingRow = body.slice(mingRowIdx, mingRowIdx + 1200);
  var meiRow = body.slice(meiRowIdx, meiRowIdx + 1200);
  assert(mingRow.indexOf('換館') >= 0, '小明有一筆候補志願是換館(候補北屯、本人原本西屯)，填表狀態欄位應該標註「換館」：' + mingRow);
  assert(meiRow.indexOf('換館') < 0, '小美的候補志願都在原本館別(西屯)，不應該標註「換館」：' + meiRow);
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
