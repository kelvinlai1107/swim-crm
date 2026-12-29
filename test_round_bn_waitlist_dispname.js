// Round BN：候補卡片核對過正式生名單之後，要顯示正式生的中文姓名，不要再
// 顯示問卷填寫時用的綽號/英文名（Kelvin反映劃位試排候補欄位裡出現
// "Ryan"/"Curry"/"Ruby"這種名字，即使已經在「學員志願總覽」手動核對過
// 這個人對應到正式生名單的哪一筆，候補卡片跟班別候補名單畫面還是顯示原始
// 填表姓名）。
//
// 資料流：RVbuildWL()（算出disp_name=核對到的正式生姓名，查不到時退回原始
// 填表姓名）-> _trialCandidatesForSlot()（劃位試排候補欄位用）/ RVwlPanel()
// （班別候補名單畫面用）-> buildPerson()（畫面上實際顯示的姓名）。
// data-name等拖曳/點擊/編輯用途要維持用原始填表姓名，不能被這次修改影響。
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

// 26S3正式生名單：黃鈺庭 坐在西屯 親子B 週六09:30 MA老師的班
sandbox._rvPrevSeasonSlots = function (h) {
  if (h !== 'X') return [];
  return [
    { day: '六', time: '09:30', cls: 'B', teacher: 'MA', students: [{ name: '黃鈺庭', special: false }] },
    { day: '六', time: '11:20', cls: 'B', teacher: 'MA', students: [{ name: '林小美', special: false }] }
  ];
};

const vm = require('vm');
vm.createContext(sandbox);
vm.runInContext(
  extractFn('_rvBuildFormalRoster') + '\n' +
  extractFn('_rvClassLetters') + '\n' +
  extractFn('_rvMatchRoster') + '\n' +
  extractFn('_trialDedupedByName') + '\n' +
  extractFn('RVbuildWL') + '\n' +
  extractFn('_rvStuMatchKey') + '\n' +
  extractFn('_rvGetStuMatch') + '\n' +
  extractFn('_rvSetStuMatch') + '\n' +
  extractFn('_rvSpecialBadge') + '\n' +
  extractFn('RVwlPanel') + '\n' +
  extractFn('RVfbTag'),
  sandbox
);
sandbox._TRIAL_CLS_LETTERS = ['N', 'A', 'B', 'C', 'D', 'E', 'F'];
vm.runInContext(extractFn('_trialCandidatesForSlot'), sandbox);
sandbox._trialIsSeated = function () { return false; };

// 「Ryan」是問卷填寫時用的英文名，跟正式生名單的姓名完全對不上；Kelvin已
// 經在「學員志願總覽」手動核對過，確認Ryan＝黃鈺庭那一筆正式生座位，所以
// 預先寫入_rvGetStuMatch()的對應覆寫
const rosterKey = '六|09:30|B|MA|黃鈺庭';
sandbox.localStorage.setItem(sandbox._rvStuMatchKey(), JSON.stringify({ 'Ryan': rosterKey }));

// 「Curry」則完全還沒核對過，_rvMatchRoster對不到任何正式生名單資料
sandbox.RV_RAW = [
  { name: 'Ryan', hall: '西屯', plan: 'change', fallback: '', cur_cls: '西屯親子B', change_reason: '單純換時段',
    submit: '2026-12-20 09:00:00', wls: [{ hall: '西屯', class: '親子B', slots: [{ rank: 1, slot: '週六 11:20' }] }] },
  { name: 'Curry', hall: '西屯', plan: 'change', fallback: '', cur_cls: '西屯親子B', change_reason: '單純換時段',
    submit: '2026-12-21 09:00:00', wls: [{ hall: '西屯', class: '親子B', slots: [{ rank: 1, slot: '週六 11:20' }] }] }
];
sandbox.RV_CHOICES = {};
sandbox.RVbuildWL();

// ---- RVbuildWL：核對過的人disp_name要是正式生中文姓名，沒核對過的要維
//      持原始填表姓名；name本身（供刪除/編輯/選擇邏輯用）都不能被動到 ----
const wl = sandbox.RV_WL['西屯親子B'];
const ryanItem = wl.find(x => x.name === 'Ryan');
const curryItem = wl.find(x => x.name === 'Curry');
assert(ryanItem && ryanItem.disp_name === '黃鈺庭', 'RVbuildWL：已核對過的「Ryan」disp_name應該是正式生姓名「黃鈺庭」，實際：' + (ryanItem && ryanItem.disp_name));
assert(ryanItem && ryanItem.name === 'Ryan', 'RVbuildWL：name本身（供刪除/編輯用）仍然要保留原始填表姓名「Ryan」');
assert(curryItem && curryItem.disp_name === 'Curry', 'RVbuildWL：還沒核對過的「Curry」對不到正式生名單，disp_name應該退回原始填表姓名');

// ---- _trialCandidatesForSlot：disp_name要傳給劃位試排候補卡片 ----
const dedupedByName = { 'Ryan': { plan: 'change' }, 'Curry': { plan: 'change' } };
const candidates = sandbox._trialCandidatesForSlot('X', '西屯', '六', '11:20', dedupedByName);
const ryanCand = candidates.find(x => x.name === 'Ryan');
const curryCand = candidates.find(x => x.name === 'Curry');
assert(ryanCand && ryanCand.disp_name === '黃鈺庭', '_trialCandidatesForSlot：Ryan的候補卡片資料應該帶有disp_name="黃鈺庭"');
assert(curryCand && curryCand.disp_name === 'Curry', '_trialCandidatesForSlot：Curry對不到正式生名單，候補卡片資料的disp_name應該還是"Curry"');

// ---- buildPerson：畫面實際顯示的姓名要用disp_name，data-name仍然是原始
//      填表姓名（拖曳/點擊編輯要用這個去找RV_RAW裡的紀錄）----
vm.runInContext(extractFn('buildPerson'), sandbox);
const ryanHtml = sandbox.buildPerson(ryanCand, 0, true, true);
assert(ryanHtml.indexOf('黃鈺庭') >= 0, '候補卡片畫面應該顯示核對過的正式生姓名「黃鈺庭」，而不是問卷填的「Ryan」：' + ryanHtml);
assert(ryanHtml.indexOf("data-name='Ryan'") >= 0, '候補卡片的data-name屬性（供拖曳/點擊編輯用）仍然要是原始填表姓名「Ryan」，不能被disp_name取代');

const curryHtml = sandbox.buildPerson(curryCand, 1, true, true);
assert(curryHtml.indexOf('Curry') >= 0, '還沒核對過的候補卡片，找不到對應正式生姓名時應該照常顯示原始填表姓名「Curry」');

// ---- RVwlPanel（班別候補名單畫面）：同一份RV_WL資料，同樣的問題一併修正 ----
sandbox.document = { getElementById: () => ({ innerHTML: '' }) };
const panelEl = { innerHTML: '' };
sandbox.document.getElementById = (id) => (id === 'rv-wl-pn' ? panelEl : { innerHTML: '' });
sandbox.RVwlPanel('西屯親子B');
assert(panelEl.innerHTML.indexOf('黃鈺庭') >= 0, '班別候補名單畫面也應該顯示核對過的正式生姓名「黃鈺庭」：' + panelEl.innerHTML.slice(0, 200));
assert(panelEl.innerHTML.indexOf('>Ryan<') < 0, '班別候補名單畫面不應該再顯示問卷填的原始姓名「Ryan」');
assert(panelEl.innerHTML.indexOf('Curry') >= 0, '班別候補名單畫面裡還沒核對過的人應該照常顯示原始填表姓名「Curry」');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
