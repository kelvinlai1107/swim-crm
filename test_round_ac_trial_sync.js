// Round AC：劃位試排同一館若有兩個分頁/裝置同時操作，指定/取消指定候補學員
// 到班次時，不應該互相蓋掉對方剛做的動作。
// 做法：不整包比較快照，而是把「這次使用者的動作」(指定/取消指定某一人)
// 重新套用在雲端目前最新的那份 placements 上。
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
const store = {};
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; }
};
sandbox.console = console;
sandbox._curSeason = '27S1';
sandbox.document = {
  getElementById: () => null // 測試時沒有真的 DOM；curHall 比對一律走「值為 'X'」的預設分支
};

const code =
  extractFn('_trialPlacementsKey') + '\n' +
  extractFn('_trialGetPlacements') + '\n' +
  extractFn('_trialSetPlacements') + '\n' +
  extractFn('_trialSyncAssignment') + '\n';
vm.createContext(sandbox);
vm.runInContext(code, sandbox);

function resetStore() { Object.keys(store).forEach(k => delete store[k]); }

// ---- Case 1：這個分頁指定「小明」到班次 2，雲端這段時間已經有別人把「小華」
// 指定到班次 5（這個分頁完全不知道）。同步後，小明、小華都應該在，不能互相蓋掉 ----
{
  resetStore();
  let renderCount = 0;
  sandbox.RVtrialRender = () => { renderCount++; };
  sandbox.window._spFetchRemoteKey = (key) => {
    assert(key === 'crm_trial_wl_X_27S1', 'Case1: 應該用正確的 key 去抓雲端資料');
    return Promise.resolve(JSON.stringify({ '小華': 5 }));
  };
  // 本機這個分頁剛剛同步存了「小明=2」（尚未反映小華）
  sandbox._trialSetPlacements('X', { '小明': 2 });
  return (async () => {
    sandbox._trialSyncAssignment('X', '小明', 2);
    await new Promise(r => setTimeout(r, 10));
    const saved = JSON.parse(store['crm_trial_wl_X_27S1']);
    assert(saved['小明'] === 2, 'Case1: 自己剛做的指定要保留');
    assert(saved['小華'] === 5, 'Case1: 雲端上別人剛做的指定不應該被蓋掉');
    assert(renderCount === 1, 'Case1: 合併到雲端的新資料後應該要刷新畫面');

    // ---- Case 2：取消指定——這個分頁取消「小明」，雲端這段時間新增了「小美=3」----
    resetStore();
    renderCount = 0;
    sandbox.window._spFetchRemoteKey = () => Promise.resolve(JSON.stringify({ '小明': 2, '小美': 3 }));
    sandbox._trialSetPlacements('X', {}); // 本機已經同步移除小明（本機快照變成空的）
    sandbox._trialSyncAssignment('X', '小明', null);
    await new Promise(r => setTimeout(r, 10));
    const saved2 = JSON.parse(store['crm_trial_wl_X_27S1']);
    assert(saved2['小明'] === undefined, 'Case2: 取消指定的那個人不應該復活');
    assert(saved2['小美'] === 3, 'Case2: 雲端上別人剛新增的指定不應該被蓋掉');

    // ---- Case 3：讀不到雲端（離線/尚未登入），應該維持本機已經同步存好的版本，不報錯、不卡住 ----
    resetStore();
    renderCount = 0;
    sandbox.window._spFetchRemoteKey = () => Promise.resolve(null);
    sandbox._trialSetPlacements('X', { '離線學員': 1 });
    sandbox._trialSyncAssignment('X', '離線學員', 1);
    await new Promise(r => setTimeout(r, 10));
    const saved3 = JSON.parse(store['crm_trial_wl_X_27S1']);
    assert(saved3['離線學員'] === 1, 'Case3: 離線時應維持本機已存好的版本');
    assert(renderCount === 0, 'Case3: 讀不到雲端時不需要額外刷新畫面');

    // ---- Case 4：沒有接上同步模組時（_spFetchRemoteKey 不存在），函式應該安靜地什麼都不做，不報錯 ----
    resetStore();
    delete sandbox.window._spFetchRemoteKey;
    sandbox._trialSetPlacements('B', { '甲館學員': 0 });
    sandbox._trialSyncAssignment('B', '甲館學員', 0); // 不應該丟例外
    const saved4 = JSON.parse(store['crm_trial_wl_B_27S1']);
    assert(saved4['甲館學員'] === 0, 'Case4: 沒有同步模組時，本機原本存好的版本要維持不變');

    // ---- Case 5：西屯、北屯分別用不同 key，互不影響 ----
    resetStore();
    sandbox.window._spFetchRemoteKey = (key) => {
      if (key === 'crm_trial_wl_X_27S1') return Promise.resolve(JSON.stringify({ '西屯甲': 1 }));
      if (key === 'crm_trial_wl_B_27S1') return Promise.resolve(JSON.stringify({ '北屯甲': 9 }));
      return Promise.resolve(null);
    };
    sandbox._trialSetPlacements('X', { '西屯甲': 1 });
    sandbox._trialSetPlacements('B', { '北屯乙': 2 });
    sandbox._trialSyncAssignment('X', '西屯甲', 1);
    sandbox._trialSyncAssignment('B', '北屯乙', 2);
    await new Promise(r => setTimeout(r, 10));
    const savedX = JSON.parse(store['crm_trial_wl_X_27S1']);
    const savedB = JSON.parse(store['crm_trial_wl_B_27S1']);
    assert(savedX['西屯甲'] === 1 && Object.keys(savedX).length === 1, 'Case5: 西屯的同步結果不應該混到北屯的資料');
    assert(savedB['北屯甲'] === 9 && savedB['北屯乙'] === 2, 'Case5: 北屯合併後應同時保有雲端原有與本機剛新增的指定');

    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
  })();
}
