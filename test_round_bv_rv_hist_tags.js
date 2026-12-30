// Round BV：Kelvin反映續報表單填寫列表裡的「學員」欄位，希望跟「正式生」
// 頁籤一樣，在姓名下面看到這個人過去每季的班級歷程（例如 2A1B3C2D）。
// 這裡測試新增的 _rvHistTagsHtml()：比對「上一季」存檔的正式生名單
// (_rvPrevSeasonSeat) 找出同一位學員的 total_s 欄位、組出跟 formalRender()
// 「歷史」欄一樣的標籤 HTML；以及 RVformFillRender() 的已填表/未填表兩種
// 列表都有把這段 HTML 放進「學員」欄位姓名下面。
//
// 2026-12-30修正：_rvHistTagsHtml原本直接讀目前這季的全域SEAT_X/SEAT_B，
// 但季別一切換到下一季（續報作業本來就是在比對「上一季」名單），SEAT_X/
// SEAT_B就會變成下一季的資料（通常是空的），導致Kelvin反映歷史標籤整排
// 都沒有顯示出來。改成讀_rvPrevSeasonSeat('X'/'B')，這裡的測試也跟著把
// 原本直接塞sandbox.SEAT_X/SEAT_B，改成stub sandbox._rvPrevSeasonSeat。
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

// ---- Part 1：_rvHistTagsHtml 單獨測試 ----
(function () {
  const sandbox = {};
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(extractFn('_rvHistTagsHtml'), sandbox);

  // 姓名＋館別只有一筆，直接比對到、正常拆解 total_s
  sandbox._rvPrevSeasonSeat = function (h) {
    if (h === 'X') return [
      { name: '陳小美', hall: '西屯', day: '三', time: '15:00', cls: 'B', teacher: '小美老師', total_s: '2A.1B' }
    ];
    return [];
  };
  let h = sandbox._rvHistTagsHtml('西屯', '陳小美');
  assert(h.indexOf('2A') >= 0 && h.indexOf('1B') >= 0, '單一比對：應同時含 2A 與 1B');
  assert(h.indexOf('class="tag') >= 0, '單一比對：應輸出 tag 標籤 HTML');

  // 0堂的段落要被過濾掉（例如 0C 不該出現）
  sandbox._rvPrevSeasonSeat = function (h) {
    if (h === 'X') return [
      { name: '林小花', hall: '西屯', day: '二', time: '09:30', cls: 'A', teacher: 'CP', total_s: '3A.0C.1D' }
    ];
    return [];
  };
  h = sandbox._rvHistTagsHtml('西屯', '林小花');
  assert(h.indexOf('3A') >= 0 && h.indexOf('1D') >= 0, '應含 3A 與 1D');
  assert(h.indexOf('0C') < 0, '0堂的段落不應出現（0C）');

  // 體驗堂 G 要被濾掉（例如 2G 不該出現在結果裡，但後面的 A/B 要保留）
  sandbox._rvPrevSeasonSeat = function (h) {
    if (h === 'X') return [
      { name: '張小華', hall: '西屯', day: '四', time: '16:20', cls: 'C', teacher: 'Lisa', total_s: '2G.3A.2B' }
    ];
    return [];
  };
  h = sandbox._rvHistTagsHtml('西屯', '張小華');
  assert(h.indexOf('2G') < 0, '體驗堂(G)不應出現在歷史標籤裡');
  assert(h.indexOf('3A') >= 0 && h.indexOf('2B') >= 0, 'G 之後的 3A/2B 仍應正常顯示');

  // 同名同館別有多筆：用 day/time/cls/teacher 進一步比對出正確那一筆
  sandbox._rvPrevSeasonSeat = function (h) {
    if (h === 'X') return [
      { name: '王小明', hall: '西屯', day: '二', time: '09:30', cls: 'A', teacher: 'CP', total_s: '1A' },
      { name: '王小明', hall: '西屯', day: '五', time: '14:00', cls: 'D', teacher: 'Amy', total_s: '4D' }
    ];
    return [];
  };
  h = sandbox._rvHistTagsHtml('西屯', '王小明', '五', '14:00', 'D', 'Amy');
  assert(h.indexOf('4D') >= 0 && h.indexOf('1A') < 0, '同名多筆：應比對到day/time/cls/teacher對應的那一筆(4D)，不是另一筆(1A)');
  h = sandbox._rvHistTagsHtml('西屯', '王小明', '二', '09:30', 'A', 'CP');
  assert(h.indexOf('1A') >= 0 && h.indexOf('4D') < 0, '同名多筆：換一組day/time/cls/teacher應比對到另一筆(1A)');

  // 同名多筆但沒給day/time/cls/teacher可以比對時：退而求其次用第一筆，不應整個拋錯
  h = sandbox._rvHistTagsHtml('西屯', '王小明');
  assert(typeof h === 'string', '同名多筆但缺比對資訊：不應拋出例外，應回傳字串(退而求其次用第一筆)');

  // 完全比對不到：回傳空字串，不應拋錯
  sandbox._rvPrevSeasonSeat = function () { return []; };
  h = sandbox._rvHistTagsHtml('北屯', '查無此人');
  assert(h === '', '完全比對不到時應回傳空字串');

  // 比對到但 total_s 是空字串：回傳空字串
  sandbox._rvPrevSeasonSeat = function (h) {
    if (h === 'B') return [{ name: '李昊澤', hall: '北屯', day: '二', time: '11:40', cls: 'A', teacher: 'CP', total_s: '' }];
    return [];
  };
  h = sandbox._rvHistTagsHtml('北屯', '李昊澤');
  assert(h === '', 'total_s為空字串時應回傳空字串');
})();

// ---- Part 2：RVformFillRender() 實際渲染結果裡，已填表/未填表列的「學員」
//      欄位姓名下面都要帶出歷史標籤 ----
(function () {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.alert = (m) => { sandbox._lastAlert = m; };
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox.document = {
    getElementById: (id) => {
      if (!sandbox._els) sandbox._els = {};
      if (!sandbox._els[id]) sandbox._els[id] = { value: '', style: {}, textContent: '', innerHTML: '' };
      return sandbox._els[id];
    },
    activeElement: null,
    querySelectorAll: () => []
  };
  sandbox._curSeason = '27S1';
  sandbox.CLS_TC = {};
  sandbox.HCL = { '西屯': 't-bl', '北屯': 't-pu' };
  sandbox.RV_MATCH_NONE_LABEL = '（查無此人）';
  sandbox.RV_CHOICES = {};
  sandbox.RV_RAW = [];

  // 西屯：陳小美(已填，原班續報，對應到上一季有total_s的座位)；王小明
  // (未填，同樣對應到上一季有total_s的座位)——這裡刻意用_rvPrevSeasonSlots
  // 跟_rvPrevSeasonSeat兩個分開的stub，模擬真實情況：「上一季的班表」(用
  // 來建roster/比對填表)跟「上一季的正式生名單」(用來查total_s歷史)本來
  // 就是兩份不同的存檔(crm_slots_x_<season> vs crm_seat_x_<season>)，不是
  // 同一份資料
  sandbox._rvPrevSeasonSlots = function (h) {
    if (h === 'X') {
      return [
        { day: '二', time: '09:30', cls: 'A', teacher: 'CP', students: [{ name: '王小明' }] },
        { day: '三', time: '15:00', cls: 'B', teacher: '小美老師', students: [{ name: '陳小美' }] }
      ];
    }
    return [];
  };
  sandbox._rvPrevSeasonSeat = function (h) {
    if (h === 'X') {
      return [
        { name: '王小明', hall: '西屯', day: '二', time: '09:30', cls: 'A', teacher: 'CP', total_s: '2A' },
        { name: '陳小美', hall: '西屯', day: '三', time: '15:00', cls: 'B', teacher: '小美老師', total_s: '1A.3B' }
      ];
    }
    return [];
  };
  sandbox.RVstuGetStartDt = function () { return ''; };
  sandbox.RVstuMatchRender = undefined;
  sandbox._rvShortReason = function (t) { return t || ''; };
  sandbox._rvGetEarlyRejected = function () { return []; };
  sandbox._rvGetFollowupList = function () { return []; };

  vm.createContext(sandbox);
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
    extractFn('_rvFmtDeletedAt') + '\n' +
    extractFn('_rvFollowupKey') + '\n' +
    extractFn('_rvGetFollowups') + '\n' +
    extractFn('_rvLatestFollowup') + '\n' +
    extractFn('RVformFillRender') + '\n';
  vm.runInContext(code, sandbox);

  // 陳小美填了一筆原班續報的表單
  sandbox.RV_RAW.push({
    name: '陳小美', hall: '西屯', plan: 'same', cur_cls: '親子B', submit: '2026-12-01 10:00', wls: []
  });

  sandbox.RVformFillRender();
  const bodyHtml = sandbox.document.getElementById('rv-form-body').innerHTML;

  assert(bodyHtml.indexOf('陳小美') >= 0, '渲染結果應包含已填表的陳小美');
  assert(bodyHtml.indexOf('王小明') >= 0, '渲染結果應包含未填表的王小明');
  // 兩個人的歷史標籤都要出現在輸出的 HTML 裡
  assert(bodyHtml.indexOf('1A') >= 0 && bodyHtml.indexOf('3B') >= 0, '已填表的陳小美：姓名下面應帶出歷史標籤(1A/3B)');
  assert(bodyHtml.indexOf('2A') >= 0, '未填表的王小明：姓名下面也應帶出歷史標籤(2A)');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
