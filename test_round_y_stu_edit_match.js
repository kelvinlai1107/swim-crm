// Round Y：「學員志願總覽」的編輯視窗，可以重新指定這筆填表資料對應到
// 上一季（例如 26S3）正式生名單裡的哪一位學員，即使原本已經自動對到某一位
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

function extractConst(name) {
  const re = new RegExp("var " + name + " ?= ?'[^']*';");
  const m = re.exec(html);
  if (!m) throw new Error('const not found: ' + name);
  return m[0];
}

let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

// ---- 假 DOM 跟假 localStorage，剛好夠讓這些函式跑起來 ----
const sandbox = {};
sandbox.window = sandbox;
sandbox.alert = (msg) => { sandbox._lastAlert = msg; };
const store = {};
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; }
};
sandbox._curSeason = '27S1';

// 「正式生名單」跟「填表資料」都用假資料：模擬「王小明」同名撞名，
// 系統一開始自動對到候選名單裡的第一位（通常是姓名+館別+班別 bytes 對出的
// 那一筆），但其實對錯人了，要能改成另一位王小明
sandbox._rvPrevSeasonSlots = function (h) {
  if (h !== 'X') return [];
  return [
    { day: '二', time: '09:00', cls: 'A', teacher: '阿明老師', students: [{ name: '王小明' }] },
    { day: '四', time: '17:00', cls: 'A', teacher: '小華老師', students: [{ name: '王小明' }] }
  ];
};

const elements = {};
sandbox.document = {
  getElementById: (id) => elements[id],
  createElement: () => ({ classList: { add() {}, remove() {} } }),
  body: { appendChild() {} }
};

// 模擬填表資料（27S1 當季的問卷回覆），plan=same 不需要候補列
sandbox.RV_RAW = [
  { name: '王小明', hall: '西屯', plan: 'same', fallback: '', cur_cls: 'A', submit: '2026-12-28 10:00:00', wls: [] }
];
sandbox._rvSaveRaw = () => {};
sandbox.RVrebuildDups = () => {};
sandbox.RVbuildWL = () => {};
sandbox.RVstuRender = () => {};
sandbox.RVstuMatchRender = () => {};
sandbox.RVrender = () => {};
sandbox.RVrenderDups = () => {};
sandbox.RVstuEditRender = () => {};

const code =
  extractConst('RV_MATCH_NONE_LABEL') + '\n' +
  extractFn('_rvClassLetters') + '\n' +
  extractFn('_rvBuildFormalRoster') + '\n' +
  extractFn('_trialDedupedByName') + '\n' +
  extractFn('_rvStuMatchKey') + '\n' +
  extractFn('_rvGetStuMatch') + '\n' +
  extractFn('_rvSetStuMatch') + '\n' +
  extractFn('_rvMatchRoster') + '\n' +
  extractFn('RVgetRawEntry') + '\n' +
  extractFn('RVstuEditOpen') + '\n' +
  extractFn('_rvEditOpenCommon') + '\n' +
  extractFn('RVstuEditSave') + '\n';

vm.createContext(sandbox);
vm.runInContext(code, sandbox);

// ---- Case 1：第一次開編輯視窗，系統只憑姓名+館別對到「唯一一筆候選」是
// 不可能的（兩筆同名），所以這筆應該落在 unresolved，目前對應顯示應為空 ----
sandbox.RVstuEditOpen('王小明', '2026-12-28 10:00:00');
assert(sandbox._rvEditMatchCurLabel === '', 'Case1: 兩筆同名候選、沒有 override 時，目前對應應該是空的（未確認）');
assert(Object.keys(sandbox._rvEditMatchLabelMap).length === 3, 'Case1: 候選清單應該包含兩位候選人 + 查無此人選項');

// ---- Case 2：使用者從清單選到「週四」那一位王小明並儲存 ----
const targetLabel = Object.keys(sandbox._rvEditMatchLabelMap).find(l => l.indexOf('週四') >= 0);
assert(!!targetLabel, 'Case2: 候選清單裡要找得到週四那一筆');
elements['rv-edit-match-inp'] = { value: targetLabel };
elements['rv-edit-fb'] = { value: '' };
sandbox.RVstuEditSave();
const saved = sandbox._rvGetStuMatch();
assert(saved['王小明'] === sandbox._rvEditMatchLabelMap[targetLabel], 'Case2: 儲存後 override 應該指向週四那一筆候選的 key');

// ---- Case 3：再次打開編輯視窗，目前對應應該顯示剛剛選的那一筆（週四），
// 證明「已經有對應（即使原本是自動對到或人工對過）」也能重新挑選 ----
sandbox.RVstuEditOpen('王小明', '2026-12-28 10:00:00');
assert(sandbox._rvEditMatchCurLabel === targetLabel, 'Case3: 重新打開後，目前對應要顯示上次儲存的選擇');

// ---- Case 4：留空不異動——不小心沒選、直接存檔不該清掉既有對應 ----
elements['rv-edit-match-inp'] = { value: '' };
elements['rv-edit-fb'] = { value: '' };
sandbox.RVstuEditSave();
assert(sandbox._rvGetStuMatch()['王小明'] === sandbox._rvEditMatchLabelMap[targetLabel], 'Case4: 欄位留空儲存，既有對應不應該被清掉');

// ---- Case 5：選「查無此人」要能正確標記成 NONE ----
elements['rv-edit-match-inp'] = { value: sandbox.RV_MATCH_NONE_LABEL };
elements['rv-edit-fb'] = { value: '' };
sandbox.RVstuEditSave();
assert(sandbox._rvGetStuMatch()['王小明'] === 'NONE', 'Case5: 選「查無此人」要寫入 NONE');

// ---- Case 6：亂打一個清單裡沒有的字，不應該被當成有效對應套用 ----
sandbox._rvSetStuMatch({}); // 重設
elements['rv-edit-match-inp'] = { value: '亂打的文字不在清單裡' };
elements['rv-edit-fb'] = { value: '' };
sandbox.RVstuEditOpen('王小明', '2026-12-28 10:00:00'); // 重新計算 curLabel/labelMap
elements['rv-edit-match-inp'] = { value: '亂打的文字不在清單裡' };
sandbox.RVstuEditSave();
assert(sandbox._rvGetStuMatch()['王小明'] === undefined, 'Case6: 清單裡選不到的文字不應該被套用成對應');

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
