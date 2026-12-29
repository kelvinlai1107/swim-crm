// Round BP：換班原因分類為「其他」時，編輯填表資料視窗新增「換館」鈕，
// 點了直接新增一筆候補志願到對方館別（西屯↔北屯），時段留空讓門市老師
// 填寫，填表時間不變；這筆候補志願不需要額外的資料欄位標記，RVbuildWL/
// _trialCandidatesForSlot/buildPerson既有的crossHall(比對p.home!==
// p.hall_label)邏輯就會自動把它算進對方館別的劃位試排候補名單，姓名下面
// 標註「(換館)」。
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

// ======== Part 1：編輯填表資料視窗——「換館」鈕的顯示/隱藏＋新增候補志願列 ========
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
  sandbox.HCL = { '西屯': 't-bl', '北屯': 't-pu' };
  sandbox.RV_MATCH_NONE_LABEL = '（查無此人）';
  sandbox.RV_EDIT_HALL_OPTS = ['西屯', '北屯'];
  sandbox.RV_EDIT_CLASS_OPTS = ['親子A', '親子B', '幼兒C', '幼兒D', '兒童E', '兒童F'];
  sandbox.RV_EDIT_DAY_OPTS = ['二', '三', '四', '五', '六'];
  sandbox.RV_CHOICES = {};
  sandbox._rvPrevSeasonSlots = function(){ return []; };

  const modalObj = { classList: { add(){}, remove(){} }, innerHTML: '' };
  const elements = { 'rv-edit-modal': modalObj };
  sandbox.document = {
    getElementById: (id) => elements[id],
    createElement: () => { const o = { classList: { add(){}, remove(){} }, innerHTML: '' }; return o; },
    body: { appendChild: (el) => { elements['rv-edit-modal'] = el; } }
  };

  const code =
    extractFn('_rvClassLetters') + '\n' +
    extractFn('_rvBuildFormalRoster') + '\n' +
    extractFn('_rvStuMatchKey') + '\n' +
    extractFn('_rvGetStuMatch') + '\n' +
    extractFn('_rvSetStuMatch') + '\n' +
    extractFn('_trialDedupedByName') + '\n' +
    extractFn('_rvMatchRoster') + '\n' +
    extractFn('_rvShortReason') + '\n' +
    extractFn('_rvFollowupKey') + '\n' +
    extractFn('_rvGetFollowups') + '\n' +
    extractFn('_rvGetFollowupList') + '\n' +
    extractFn('RVstuEditOpen') + '\n' +
    extractFn('_rvEditOpenCommon') + '\n' +
    extractFn('RVgetRawEntry') + '\n' +
    extractFn('RVstuEditRender') + '\n' +
    extractFn('_rvEditSetPlan') + '\n' +
    extractFn('_rvEditSetFallback') + '\n' +
    extractFn('_rvEditSetReason') + '\n' +
    extractFn('_rvEditRowSet') + '\n' +
    extractFn('_rvEditAddRow') + '\n' +
    extractFn('_rvEditRemoveRow') + '\n' +
    extractFn('_rvEditAddTransferRow') + '\n';

  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  // 西屯學員，換班原因是「能力升級要換班」——不是「其他」，不應該出現換館鈕
  sandbox.RV_RAW = [
    { name: '小明', hall: '西屯', plan: 'change', fallback: '', cur_cls: 'A', submit: '2026-12-20 10:00:00', wls: [{ hall: '西屯', class: '親子A', slots: [{ rank: 1, slot: '週二 09:30' }] }], change_reason: '能力升級要換班' }
  ];
  sandbox.RVstuEditOpen('小明', '2026-12-20 10:00:00');
  var html1 = sandbox.document.getElementById('rv-edit-modal').innerHTML;
  assert(html1.indexOf('換館候補志願') < 0, '換班原因是「能力升級」(不是其他)時，不應該出現「換館候補志願」鈕');

  // 換班原因文字框onchange即時改成「其他」分類的文字，鈕應該馬上跳出來
  sandbox._rvEditSetReason('其他：想換去北屯館上課');
  var html2 = sandbox.document.getElementById('rv-edit-modal').innerHTML;
  assert(html2.indexOf('換館候補志願') >= 0, '換班原因改成「其他」分類的文字後，「換館候補志願」鈕應該跳出來');
  assert(sandbox._rvEditEntry.change_reason === '其他：想換去北屯館上課', '_rvEditSetReason應該即時更新window._rvEditEntry.change_reason');

  // 點「換館」：西屯學員應該新增一筆hall='北屯'的候補志願列，時段留空、
  // 志願序接在最後面，e.submit(填表時間)完全不變
  var beforeSubmit = sandbox._rvEditEntry.submit;
  var rowsBefore = sandbox._rvEditRows.length;
  sandbox._rvEditAddTransferRow();
  assert(sandbox._rvEditRows.length === rowsBefore + 1, '換館鈕應該新增一列候補志願');
  var newRow = sandbox._rvEditRows[sandbox._rvEditRows.length - 1];
  assert(newRow.hall === '北屯', '西屯學員換館，新增的候補志願列館別應該是「北屯」，實際：' + newRow.hall);
  assert(!newRow.time, '換館新增的候補志願時段應該留空，讓門市老師自己填寫');
  assert(newRow.rank === rowsBefore + 1, '換館新增的候補志願志願序應該接在最後面');
  assert(sandbox._rvEditEntry.submit === beforeSubmit, '換館不應該改動原本的填表時間(e.submit)');

  // 反過來：北屯學員點換館，應該新增西屯的候補志願列
  sandbox.RV_RAW.push({ name: '小華', hall: '北屯', plan: 'change', fallback: '', cur_cls: 'C', submit: '2026-12-21 09:00:00', wls: [], change_reason: '其他' });
  sandbox.RVstuEditOpen('小華', '2026-12-21 09:00:00');
  sandbox._rvEditAddTransferRow();
  var huaRow = sandbox._rvEditRows[sandbox._rvEditRows.length - 1];
  assert(huaRow.hall === '西屯', '北屯學員換館，新增的候補志願列館別應該是「西屯」，實際：' + huaRow.hall);
})();

// ======== Part 2：劃位試排候補卡片——換館候補志願要顯示「(換館)」 ========
(function(){
  const sandbox = {};
  sandbox.window = sandbox;
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox._curSeason = '27S1';
  sandbox._TRIAL_LETTER_LABEL = { A: '親子A', B: '親子B', C: '幼兒C', D: '幼兒D', E: '兒童E', F: '兒童F' };
  sandbox.HCL = { '西屯': 't-bl', '北屯': 't-pu' };
  sandbox.CLS_TC = { '親子B': 't-tl' };
  sandbox._rvPrevSeasonSlots = function(){ return []; };
  sandbox.RV_CHOICES = {};

  const vm2 = require('vm');
  vm2.createContext(sandbox);
  vm2.runInContext(
    extractFn('_rvBuildFormalRoster') + '\n' +
    extractFn('_rvClassLetters') + '\n' +
    extractFn('_rvStuMatchKey') + '\n' +
    extractFn('_rvGetStuMatch') + '\n' +
    extractFn('_rvSetStuMatch') + '\n' +
    extractFn('_rvMatchRoster') + '\n' +
    extractFn('_trialDedupedByName') + '\n' +
    extractFn('RVbuildWL') + '\n' +
    extractFn('_rvSpecialBadge') + '\n' +
    extractFn('RVfbTag'),
    sandbox
  );
  sandbox._TRIAL_CLS_LETTERS = ['N', 'A', 'B', 'C', 'D', 'E', 'F'];
  vm2.runInContext(extractFn('_trialCandidatesForSlot'), sandbox);
  vm2.runInContext(extractFn('buildPerson'), sandbox);
  sandbox._trialIsSeated = function () { return false; };

  // 小明：家在西屯(home)，但有一筆候補志願填的是北屯親子B——這就是「換館」
  // 候補志願。小美：家在西屯，候補志願也是西屯親子B——一般候補，不是換館。
  sandbox.RV_RAW = [
    { name: '小明', hall: '西屯', plan: 'change', fallback: '', cur_cls: '西屯親子A', change_reason: '其他',
      submit: '2026-12-20 09:00:00', wls: [{ hall: '北屯', class: '親子B', slots: [{ rank: 1, slot: '週六 11:20' }] }] },
    { name: '小美', hall: '西屯', plan: 'change', fallback: '', cur_cls: '西屯親子A', change_reason: '能力升級要換班',
      submit: '2026-12-20 09:05:00', wls: [{ hall: '西屯', class: '親子B', slots: [{ rank: 1, slot: '週六 11:20' }] }] }
  ];
  sandbox.RVbuildWL();

  var dedupedByName = { '小明': { plan: 'change' }, '小美': { plan: 'change' } };
  var candsBeitun = sandbox._trialCandidatesForSlot('B', '北屯', '六', '11:20', dedupedByName);
  var candsXitun = sandbox._trialCandidatesForSlot('X', '西屯', '六', '11:20', dedupedByName);

  var mingCand = candsBeitun.find(function(x){ return x.name === '小明'; });
  assert(mingCand, '小明的換館候補志願應該出現在北屯這一格的候補名單裡');
  var mingHtml = sandbox.buildPerson(mingCand, 0, true, true);
  assert(mingHtml.indexOf('(換館)') >= 0, '小明是換館候補志願(home=西屯，但候補北屯)，候補卡片姓名下面應該標註「(換館)」：' + mingHtml);

  var meiCand = candsXitun.find(function(x){ return x.name === '小美'; });
  assert(meiCand, '小美的一般候補志願應該出現在西屯這一格的候補名單裡');
  var meiHtml = sandbox.buildPerson(meiCand, 0, true, true);
  assert(meiHtml.indexOf('(換館)') < 0, '小美是一般候補志願(home跟候補館別相同)，不應該標註「(換館)」：' + meiHtml);
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
