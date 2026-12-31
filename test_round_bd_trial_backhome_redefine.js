// Round BD：重新定義劃位試排「淺紫色底色(backHome)」的意義與拖曳邏輯
//
// Kelvin的需求：
// 1) 候補換班生要能直接從候補名單把自己拖回原本的原班格子（之前因為
//    RVtrialAssignCandidate()「already.slotIdx===slotIdx就直接return」的
//    保護，導致候補生明明還坐在自己原班的keep座位上，拖到同一格完全沒
//    反應，像是拖不進去）
// 2) 拖回原班後要顯示淺紫色底色，代表「候補換班生確認換班沒談成，留在
//    原班」——不管是直接拖回同一格，還是先換到別班、繞一圈又拖回原班，
//    都要是這個狀態
// 3) 重新定義：淺紫色底色只代表「換班生(plan==='change')」這個情境。純
//    原班續報(plan不是change)的學員被Kelvin手動搬去別班、又搬回自己原本
//    這一班，不需要任何特別底色，應該直接恢復成普通原班續報(keep)顯示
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

const vm = require('vm');

function makeSandbox(){
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.alert = function(){};
  sandbox.cmSaveLocal = function(){};
  sandbox.RVtrialRender = function(){};
  vm.createContext(sandbox);
  vm.runInContext(
    extractFn('_trialDedupedByName') + '\n' +
    extractFn('_trialDedupedByNameForSeat') + '\n' +
    extractFn('_trialIsSeated') + '\n' +
    extractFn('_trialAvailableSeats') + '\n' +
    extractFn('_trialOccupySeat') + '\n' +
    extractFn('_trialVacateSeat') + '\n' +
    extractFn('RVtrialAssignCandidate') + '\n' +
    extractFn('RVtrialUnassignCandidate'),
    sandbox
  );
  return sandbox;
}

function freshFixtures(sandbox, plan){
  // slotIdx 0：許小婷/林大明自己的原班（西屯 週三 16:30 C班 JM老師）
  // slotIdx 1：要試著換過去的別班（西屯 週四 09:30 D班 RB老師），一個空位
  sandbox.SLOTS_X = [
    { day:'三', time:'16:30', cls:'C', teacher:'JM', col:0,
      students:[ { order:1, name:'測試生', empty:false, special:false, _trial:'keep' } ] },
    { day:'四', time:'09:30', cls:'D', teacher:'RB', col:0,
      students:[ { order:1, name:'', empty:true, special:false } ] }
  ];
  sandbox.SLOTS_B = [];
  sandbox.SEAT_X = [ { order:'1', teacher:'JM', day:'三', time:'16:30', cls:'C',
    parent:'王小姐', name:'測試生', dob:'2020-01-01', total_s:'', seasons:'', phone:'0912345678',
    special:false, upgrade:'', hall:'西屯' } ];
  sandbox.SEAT_B = [];
  sandbox.RV_RAW = [ { name:'測試生', hall:'西屯', plan:plan, fallback:'', cur_cls:'C',
    change_reason: plan==='change' ? '能力升級要換班' : '', submit:'2026-12-20 09:00:00',
    wls: plan==='change' ? [{hall:'西屯', class:'D', slots:[{rank:1, slot:'週四 09:30'}]}] : [] } ];
  sandbox.RV_CHOICES = {};
}

// ---- 情境1：候補換班生(plan==='change')還坐在自己原班的keep座位，直接
// 把候補卡片拖回同一格——要能生效，轉成switchin+movedFrom(自己)，不能
// 什麼都不做 ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'change');
  sandbox.RVtrialAssignCandidate('X', '測試生', 0);
  var seat = sandbox.SLOTS_X[0].students[0];
  assert(seat._trial === 'switchin', '候補換班生拖回自己原本的原班格子，應該要生效、轉成switchin，不能維持keep沒反應（拖不進去）：' + seat._trial);
  assert(seat._movedFrom && seat._movedFrom.day==='三' && seat._movedFrom.time==='16:30' && seat._movedFrom.cls==='C' && seat._movedFrom.teacher==='JM',
    'movedFrom要指向自己這一格本身，backHome(淺紫色)判定才會成立：' + JSON.stringify(seat._movedFrom));
  assert(sandbox.SEAT_X.length === 1, '直接拖回同一格不應該在正式生名單產生重複紀錄：' + sandbox.SEAT_X.length);
})();

// ---- 情境2：純原班續報(plan==='same')的學員拖回自己原本的座位——應該
// 什麼都不做（維持keep，沒有movedFrom） ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'same');
  sandbox.RVtrialAssignCandidate('X', '測試生', 0);
  var seat = sandbox.SLOTS_X[0].students[0];
  assert(seat._trial === 'keep', '純原班續報的學員拖回自己原本的座位，應該維持keep、不做任何事：' + seat._trial);
  assert(!seat._movedFrom, '純原班續報的學員不應該被加上movedFrom');
})();

// ---- 情境3：候補換班生先換到別班(classA)，又繞一圈拖回原班——最後應該
// 還是switchin+movedFrom(自己)，正式生名單不能有重複紀錄 ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'change');
  sandbox.RVtrialAssignCandidate('X', '測試生', 1); // 換到classA
  var seatA = sandbox.SLOTS_X[1].students[0];
  assert(seatA._trial === 'switchin' && seatA.name==='測試生', '換到別班後，別班座位應該是switchin狀態');
  assert(seatA._movedFrom && seatA._movedFrom.cls==='C', '換到別班後movedFrom要記住真正的原班(C班)：' + JSON.stringify(seatA._movedFrom));
  assert(sandbox.SLOTS_X[0].students[0].empty === true, '換到別班後，原本的原班座位應該空出來');

  sandbox.RVtrialAssignCandidate('X', '測試生', 0); // 繞一圈拖回原班
  var seatBack = sandbox.SLOTS_X[0].students[0];
  assert(seatBack._trial === 'switchin' && seatBack.name==='測試生', '繞一圈拖回原班後，應該還是switchin（backHome淺紫色的底層狀態）：' + seatBack._trial);
  assert(seatBack._movedFrom && seatBack._movedFrom.day==='三' && seatBack._movedFrom.time==='16:30' && seatBack._movedFrom.cls==='C' && seatBack._movedFrom.teacher==='JM',
    '繞一圈拖回原班後movedFrom要指向自己這一格本身：' + JSON.stringify(seatBack._movedFrom));
  assert(sandbox.SLOTS_X[1].students[0].empty === true, '繞一圈拖回原班後，classA的座位應該空出來');
  var seatXCount = sandbox.SEAT_X.filter(function(r){ return r.name==='測試生'; }).length;
  assert(seatXCount === 1, '換班生搬來搬去最後回到原班，正式生名單(SEAT_X)不應該產生重複紀錄，實際筆數：' + seatXCount);
})();

// ---- 情境4：純原班續報(plan==='same')學員被搬去別班(classA)又搬回原
// 班——最後應該恢復成keep，不是switchin，不能有橘底/淺紫底特別標記 ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'same');
  sandbox.RVtrialAssignCandidate('X', '測試生', 1); // 暫時搬去別班
  assert(sandbox.SLOTS_X[1].students[0]._trial === 'switchin', '原班續報學員暫時搬去別班時，那個座位本身還是要顯示switchin(協調換班的樣式)');

  sandbox.RVtrialAssignCandidate('X', '測試生', 0); // 搬回原班
  var seatBack = sandbox.SLOTS_X[0].students[0];
  assert(seatBack._trial === 'keep', '原班續報學員搬去別班又搬回原班後，應該恢復成普通原班續報(keep)，不是switchin：' + seatBack._trial);
  assert(!seatBack._movedFrom, '恢復成keep後不應該殘留movedFrom');
  assert(seatBack.name === '測試生', '搬回原班後座位上的名字要正確：' + seatBack.name);
  var seatXCount = sandbox.SEAT_X.filter(function(r){ return r.name==='測試生'; }).length;
  assert(seatXCount === 1, '原班續報學員搬來搬去最後回到原班，正式生名單(SEAT_X)不應該產生重複紀錄，實際筆數：' + seatXCount);
  var recoveredRecord = sandbox.SEAT_X.filter(function(r){ return r.name==='測試生'; })[0];
  assert(recoveredRecord.parent === '王小姐' && recoveredRecord.phone === '0912345678',
    '恢復成keep時，正式生名單裡原本就有的家長/電話等資料要保留，不能洗成空白：' + JSON.stringify(recoveredRecord));
})();

// ---- 情境5：候補換班生確認換班沒談成、回到原班(backHome淺紫色狀態)後，
// 如果又把他拖回候補名單——座位要能正確恢復成普通keep，正式生名單不能
// 有資料遺失或重複，而且要能重新出現在候補名單裡 ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'change');
  sandbox.RVtrialAssignCandidate('X', '測試生', 0); // 直接拖回原班，標成backHome
  assert(sandbox.SLOTS_X[0].students[0]._trial === 'switchin', '前置條件：候補換班生應該已經是backHome(switchin)狀態');

  sandbox.RVtrialUnassignCandidate('X', '測試生'); // 再拖回候補名單
  var seatAfter = sandbox.SLOTS_X[0].students[0];
  assert(seatAfter._trial === 'keep', '把backHome狀態的候補換班生拖回候補名單後，座位應該恢復成普通keep：' + seatAfter._trial);
  assert(seatAfter.name === '測試生', '恢復keep後座位上的名字不應該消失：' + seatAfter.name);
  assert(!seatAfter.empty, '恢復keep後座位不應該被誤判成空位');
  var seatXCount = sandbox.SEAT_X.filter(function(r){ return r.name==='測試生'; }).length;
  assert(seatXCount === 1, '拖回候補名單後，正式生名單(SEAT_X)不應該產生重複或遺失紀錄，實際筆數：' + seatXCount);

  var stillSeated = sandbox._trialIsSeated('X', '測試生'); // 不含includeKeep，候補名單用這個判斷是否要濾掉
  assert(stillSeated === null, '恢復成keep後，應該重新被候補名單判定為「還沒處理」，可以再次出現在候補名單裡：' + JSON.stringify(stillSeated));
})();

// ---- RV_TRIAL_COLORS.backHome的文字說明要更新，不能再寫錯誤的「原班續
// 報，移動後又回原班」----
(function(){
  assert(html.indexOf("label:'原班續報，移動後又回原班'") < 0,
    'RV_TRIAL_COLORS.backHome的文字已經不準確(淺紫色現在代表換班生候補沒談成，不是原班續報)，不應該繼續出現在程式碼裡');
  var m = /backHome:\s*\{label:'([^']*)'/.exec(html);
  assert(m && m[1].indexOf('原班續報') < 0, 'backHome的label文字不應該再提到「原班續報」：' + (m && m[1]));
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
