// Round DX：劃位試排兩個新bug修正
//
// 1) 換班生(plan==='change')/不續報(plan==='rest')的學員，候補志願成功補
//    進新班之後，原班格子底下的「xxx(換班)」灰字備註不應該消失——之前
//    _trialVacateSeat()把離開的keep座位直接清空、沒有留下_vacated備查，
//    候補成功進新班之後原班那格的footnote就不見了
// 2) 純原班續報(plan不是change/rest)的學員，如果被拖出自己的座位、但沒
//    有拖進任何一個班級格子(例如拖到候補名單那一區)，人不應該整個消失，
//    應該要維持留在原班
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
  // slotIdx 0：學員自己的原班（西屯 週三 16:30 C班 JM老師）
  // slotIdx 1：要換過去的別班（西屯 週四 09:30 D班 RB老師），一個空位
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

// ---- 情境1：換班生(plan==='change')候補成功補進新班後，原班座位要留下
// _vacated備查(換班)，不能整個被清空、沒有任何留痕 ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'change');
  sandbox.RVtrialAssignCandidate('X', '測試生', 1); // 候補成功補進D班
  var origSeat = sandbox.SLOTS_X[0].students[0];
  assert(origSeat.empty === true, '候補成功補進新班後，原班座位應該空出來：' + origSeat.empty);
  assert(origSeat._vacated && origSeat._vacated.name === '測試生' && origSeat._vacated.note === '換班',
    '候補成功補進新班後，原班座位應該留下_vacated備查，讓原班格子底下繼續顯示「測試生(換班)」：' + JSON.stringify(origSeat._vacated));
  var newSeat = sandbox.SLOTS_X[1].students[0];
  assert(newSeat.name === '測試生' && newSeat._trial === 'switchin', '新班座位應該正確坐進候補生：' + JSON.stringify(newSeat));
})();

// ---- 情境2：不續報(plan==='rest')學員若被Kelvin手動搬去別班座位讓出
// 來（跟換班同一套機制），原班座位一樣要留下_vacated備查(不續報) ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'rest');
  sandbox.RVtrialAssignCandidate('X', '測試生', 1);
  var origSeat = sandbox.SLOTS_X[0].students[0];
  assert(origSeat._vacated && origSeat._vacated.note === '不續報',
    '不續報學員的座位讓出後，也要留下_vacated備查(不續報)：' + JSON.stringify(origSeat._vacated));
})();

// ---- 情境3：换班生离开原班座位后，若有别的候补生被拖进这个已经留痕的
// 空位，原本的_vacated备注要继续保留（跟新占用者同时显示），不能被新
// 占用者盖掉 ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'change');
  sandbox.RVtrialAssignCandidate('X', '測試生', 1); // 測試生換班走了，C班空出來並留下_vacated
  // 模擬另一個候補生「新候補」被拖進C班剛剛空出來的這個座位
  sandbox.RV_RAW.push({ name:'新候補', hall:'西屯', plan:'change', fallback:'', cur_cls:'A',
    change_reason:'原時間無法安排', submit:'2026-12-21 09:00:00',
    wls:[{hall:'西屯', class:'C', slots:[{rank:1, slot:'週三 16:30'}]}] });
  sandbox.RVtrialAssignCandidate('X', '新候補', 0);
  var seat = sandbox.SLOTS_X[0].students[0];
  assert(seat.name === '新候補' && seat.empty === false, '新候補應該正確坐進C班剛空出來的座位：' + JSON.stringify(seat));
  assert(seat._vacated && seat._vacated.name === '測試生' && seat._vacated.note === '換班',
    '新候補坐進來後，原本測試生換班留下的_vacated備查不應該被蓋掉，兩個資訊要同時存在：' + JSON.stringify(seat._vacated));
})();

// ---- 情境4：純原班續報(plan不是change/rest)學員被拖出座位、但沒有拖進
// 任何班級格子(拖到候補名單區)——應該是no-op，人要留在原班，不能消失 ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'same');
  sandbox.RVtrialUnassignCandidate('X', '測試生');
  var seat = sandbox.SLOTS_X[0].students[0];
  assert(seat.name === '測試生' && seat.empty === false && seat._trial === 'keep',
    '純原班續報學員被拖到候補名單區(不是拖進班級)應該是no-op，名字要留在原班：' + JSON.stringify(seat));
  var seatXCount = sandbox.SEAT_X.filter(function(r){ return r.name==='測試生'; }).length;
  assert(seatXCount === 1, '正式生名單(SEAT_X)不應該有任何變動：' + seatXCount);
})();

// ---- 情境5：同一個狀況，沒有填過問卷(dedupedByName裡沒有這個人)的原班
// 續報學員，也要是no-op ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'same');
  sandbox.RV_RAW = []; // 完全沒有填表資料
  sandbox.RVtrialUnassignCandidate('X', '測試生');
  var seat = sandbox.SLOTS_X[0].students[0];
  assert(seat.name === '測試生' && seat.empty === false && seat._trial === 'keep',
    '沒有填表資料的原班續報學員被拖到候補名單區也應該是no-op：' + JSON.stringify(seat));
})();

// ---- 情境6：換班生(plan==='change')如果真的被拖到候補名單區取消安排，
// 仍然要能正常運作(不受新guard影響，不是no-op) ----
(function(){
  var sandbox = makeSandbox();
  freshFixtures(sandbox, 'change');
  sandbox.RVtrialUnassignCandidate('X', '測試生'); // 直接從候補名單拖出候補(取消安排)
  var seat = sandbox.SLOTS_X[0].students[0];
  assert(seat.empty === true, '換班生被拖到候補名單取消安排，原本keep座位應該正常被騰出來(不受guard保護)：' + JSON.stringify(seat));
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
