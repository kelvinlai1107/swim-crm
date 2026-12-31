// Round DZ：追蹤紀錄要能刪除，刪除後「列表檢視」「填單狀況一覽」也要恢復
// 正確狀態
//
// Kelvin的需求：表單未填、已填之後的追蹤，要能刪除追蹤紀錄，刪除追蹤紀錄
// 之後，「填單狀況一覽」也要恢復正確的狀態（例如剛好刪掉唯一一筆填表後
// 的追蹤紀錄，姓名後面的（已確認）要立刻恢復成（未確認））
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
  sandbox._curSeason = '27S1';
  sandbox._msalEmail = 'kelvin1107@lalasobaby.com';
  sandbox.alert = function(m){ sandbox._lastAlert = m; };
  sandbox._confirmReturn = true;
  sandbox.confirm = function(m){ sandbox._lastConfirm = m; return sandbox._confirmReturn; };
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = v; },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox._rvPrevSeasonSlots = function(h){
    if(h!=='X') return [];
    return [{ day:'三', time:'16:30', cls:'C', teacher:'JM', students:[{name:'許小婷', empty:false, special:false}] }];
  };
  const code =
    extractFn('_rvBuildFormalRoster') + '\n' +
    extractFn('_rvClassLetters') + '\n' +
    extractFn('_rvStuMatchKey') + '\n' +
    extractFn('_rvGetStuMatch') + '\n' +
    extractFn('_rvSetStuMatch') + '\n' +
    extractFn('_trialDedupedByName') + '\n' +
    extractFn('_rvMatchRoster') + '\n' +
    extractFn('_rvFmtDeletedAt') + '\n' +
    extractFn('_rvFollowupKey') + '\n' +
    extractFn('_rvGetFollowups') + '\n' +
    extractFn('_rvSetFollowups') + '\n' +
    extractFn('_rvGetFollowupList') + '\n' +
    extractFn('_rvLatestFollowup') + '\n' +
    extractFn('_rvAddFollowup') + '\n' +
    extractFn('_rvDeleteFollowup') + '\n' +
    extractFn('_rvRosterKeyIsFilled') + '\n' +
    extractFn('_rvFollowupHasPostFill') + '\n';
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox;
}

var baseSandbox = makeSandbox();
var roster = baseSandbox._rvBuildFormalRoster();
var xuKey = roster.find(function(r){ return r.name === '許小婷'; }).key;

// ==== Part 1：_rvDeleteFollowup 核心邏輯（不需要DOM）====

(function(){
  var sandbox = makeSandbox();
  sandbox._rvAddFollowup('27S1', xuKey, 'A：已傳Line提醒', false);
  sandbox._rvAddFollowup('27S1', xuKey, 'B：已電話聯繫', false);
  sandbox._rvAddFollowup('27S1', xuKey, 'C：已訊息確認續報方案', true);
  assert(sandbox._rvGetFollowupList('27S1', xuKey).length === 3, '前置：應該有3筆追蹤紀錄');

  // 刪除中間那一筆(idx=1，'B')
  sandbox._rvDeleteFollowup('27S1', xuKey, 1);
  var list = sandbox._rvGetFollowupList('27S1', xuKey);
  assert(list.length === 2, '刪除中間那一筆後應該剩2筆：' + list.length);
  assert(list[0].note.indexOf('A：') === 0 && list[1].note.indexOf('C：') === 0,
    '刪除中間那一筆(B)後，剩下的應該是A跟C，順序不變，不能刪錯筆：' + JSON.stringify(list.map(function(x){return x.note;})));

  // 超出範圍的idx應該是no-op
  sandbox._rvDeleteFollowup('27S1', xuKey, 99);
  sandbox._rvDeleteFollowup('27S1', xuKey, -1);
  assert(sandbox._rvGetFollowupList('27S1', xuKey).length === 2, '超出範圍的idx應該是no-op，不應該誤刪：' + sandbox._rvGetFollowupList('27S1', xuKey).length);

  // 刪到只剩最後一筆，再刪掉它——整個roster key要從儲存資料裡消失，不是
  // 留著一個空陣列
  sandbox._rvDeleteFollowup('27S1', xuKey, 0); // 刪掉A
  sandbox._rvDeleteFollowup('27S1', xuKey, 0); // 刪掉C(現在是idx0)
  assert(sandbox._rvGetFollowupList('27S1', xuKey).length === 0, '全部刪完後應該是空陣列');
  var allStored = sandbox._rvGetFollowups('27S1');
  assert(!(xuKey in allStored), '全部刪完後，整個roster key應該從儲存資料裡移除，不留空陣列：' + JSON.stringify(allStored));
})();

// ==== Part 2：刪除之後「填單狀況一覽」的已確認/未確認判斷要正確恢復 ====

(function(){
  var sandbox = makeSandbox();
  sandbox._rvAddFollowup('27S1', xuKey, '已傳Line提醒', false);
  assert(sandbox._rvFollowupHasPostFill('27S1', xuKey) === false,
    '只有填表前的追蹤紀錄時，應該還是「未確認」');

  sandbox._rvAddFollowup('27S1', xuKey, '已訊息確認續報方案', true);
  assert(sandbox._rvFollowupHasPostFill('27S1', xuKey) === true,
    '有一筆filled:true的追蹤紀錄後，應該變成「已確認」');

  // 刪掉這筆filled:true的紀錄（它現在是idx1）——「已確認」應該要立刻恢復
  // 成「未確認」，不能繼續殘留舊狀態
  sandbox._rvDeleteFollowup('27S1', xuKey, 1);
  assert(sandbox._rvFollowupHasPostFill('27S1', xuKey) === false,
    '刪掉唯一一筆filled:true的追蹤紀錄後，「已確認」應該恢復成「未確認」，不能誤導門市老師：' + sandbox._rvFollowupHasPostFill('27S1', xuKey));
  assert(sandbox._rvGetFollowupList('27S1', xuKey).length === 1,
    '刪掉filled:true那一筆後，填表前的那一筆應該還在');
})();

// ==== Part 3：RVfollowupRender() + RVfollowupDeleteEntry() 整合測試(含假DOM) ====

(function(){
  var sandbox = makeSandbox();
  sandbox._rvAddFollowup('27S1', xuKey, 'A：第一筆', false);
  sandbox._rvAddFollowup('27S1', xuKey, 'B：第二筆', false);
  sandbox._rvAddFollowup('27S1', xuKey, 'C：第三筆', true);

  var elements = {};
  function makeClassList(){
    var set = {};
    return { add:function(c){set[c]=true;}, remove:function(c){delete set[c];}, contains:function(c){return !!set[c];} };
  }
  sandbox.document = {
    getElementById: function(id){ return elements[id]; },
    createElement: function(){ return { style:{}, className:'', appendChild:function(){}, classList: makeClassList() }; },
    body: { appendChild: function(el){ elements['rv-followup-modal'] = el; } }
  };
  sandbox.RVformFillRender = function(){ sandbox._formFillRenderCalled = (sandbox._formFillRenderCalled||0)+1; };
  sandbox.RVformStatusGridRender = function(){ sandbox._statusGridRenderCalled = (sandbox._statusGridRenderCalled||0)+1; };

  var code2 = extractFn('RVfollowupOpen') + '\n' + extractFn('RVfollowupRender') + '\n' + extractFn('RVfollowupDeleteEntry');
  vm.runInContext(code2, sandbox);

  sandbox.RVfollowupOpen(xuKey);
  var renderedHtml = elements['rv-followup-modal'].innerHTML;

  // 畫面上新的排最上面(C,B,A)，但每一筆刪除按鈕要對應到它在原始陣列裡的
  // 真正位置(C=idx2, B=idx1, A=idx0)，不是畫面上reverse過的順序(0,1,2)
  var idxC = renderedHtml.indexOf('RVfollowupDeleteEntry(2)');
  var idxB = renderedHtml.indexOf('RVfollowupDeleteEntry(1)');
  var idxA = renderedHtml.indexOf('RVfollowupDeleteEntry(0)');
  var noteC = renderedHtml.indexOf('C：第三筆');
  var noteB = renderedHtml.indexOf('B：第二筆');
  var noteA = renderedHtml.indexOf('A：第一筆');
  assert(idxC>=0 && idxB>=0 && idxA>=0, '畫面上三筆都應該要有對應的刪除按鈕：' + JSON.stringify({idxC:idxC,idxB:idxB,idxA:idxA}));
  assert(idxC < noteC && idxC < idxB, 'C排最上面，它的刪除按鈕(idx=2)要出現在C的內容前面、也要在B的區塊之前');
  assert(idxB < noteB && idxB < idxA, 'B排中間，它的刪除按鈕(idx=1)要出現在B的內容前面、也要在A的區塊之前');
  assert(idxA < noteA, 'A排最下面，它的刪除按鈕(idx=0)要出現在A的內容前面');

  // 點擊C那一筆的刪除按鈕(RVfollowupDeleteEntry(2))，confirm按下確定
  sandbox._confirmReturn = true;
  sandbox.RVfollowupDeleteEntry(2);
  var listAfter = sandbox._rvGetFollowupList('27S1', xuKey);
  assert(listAfter.length === 2, '刪除後應該剩2筆');
  assert(listAfter[0].note==='A：第一筆' && listAfter[1].note==='B：第二筆',
    '應該刪到正確的那一筆(C)，剩下A跟B：' + JSON.stringify(listAfter.map(function(x){return x.note;})));
  assert(sandbox._formFillRenderCalled >= 1, '刪除追蹤紀錄後應該重新呼叫RVformFillRender()，讓「列表檢視」恢復正確狀態');
  assert(sandbox._statusGridRenderCalled >= 1, '刪除追蹤紀錄後應該重新呼叫RVformStatusGridRender()，讓「填單狀況一覽」恢復正確狀態');
  assert(elements['rv-followup-modal'].innerHTML.indexOf('C：第三筆') < 0,
    '刪除後視窗本身也要重畫，不應該繼續顯示已經刪掉的那一筆');

  // confirm按下取消——不應該真的刪除
  var beforeCancel = sandbox._rvGetFollowupList('27S1', xuKey).length;
  sandbox._confirmReturn = false;
  sandbox.RVfollowupDeleteEntry(0);
  assert(sandbox._rvGetFollowupList('27S1', xuKey).length === beforeCancel,
    'confirm按下取消時，不應該真的刪除任何紀錄');
})();

// ==== Part 4：RVeditFollowupRender() + RVeditFollowupDeleteEntry()——
// 「填表後」容器只顯示filled:true的紀錄，但刪除要對應到完整陣列裡的真正
// 位置，不能用filter過後的index(這是最容易出錯、最需要驗證的地方) ====

(function(){
  var sandbox = makeSandbox();
  // 完整陣列(idx 0~3)：未填, 已填, 未填, 已填——故意交錯排列
  sandbox._rvAddFollowup('27S1', xuKey, '填表前-0', false); // idx0
  sandbox._rvAddFollowup('27S1', xuKey, '填表後-1', true);  // idx1
  sandbox._rvAddFollowup('27S1', xuKey, '填表前-2', false); // idx2
  sandbox._rvAddFollowup('27S1', xuKey, '填表後-3', true);  // idx3

  var elements = { 'rv-edit-followup-postfill': { innerHTML:'' } };
  sandbox.document = { getElementById: function(id){ return elements[id]; } };
  sandbox.window._rvEditFollowupKey = xuKey;
  sandbox._rvSaveCalled = 0;
  sandbox.RVstuEditSave = function(){ sandbox._rvSaveCalled++; };
  sandbox.RVformFillRender = function(){ sandbox._formFillRenderCalled2 = (sandbox._formFillRenderCalled2||0)+1; };
  sandbox.RVformStatusGridRender = function(){ sandbox._statusGridRenderCalled2 = (sandbox._statusGridRenderCalled2||0)+1; };

  var code3 = extractFn('RVeditFollowupRender') + '\n' + extractFn('RVeditFollowupDeleteEntry');
  vm.runInContext(code3, sandbox);

  sandbox.RVeditFollowupRender();
  var postfillHtml = elements['rv-edit-followup-postfill'].innerHTML;
  assert(postfillHtml.indexOf('填表前-0') < 0 && postfillHtml.indexOf('填表前-2') < 0,
    '「填表後」容器不應該顯示filled:false的紀錄');
  assert(postfillHtml.indexOf('填表後-1') >= 0 && postfillHtml.indexOf('填表後-3') >= 0,
    '「填表後」容器應該顯示兩筆filled:true的紀錄');

  // 關鍵驗證：顯示出來的兩筆雖然在畫面上只排第0、第1個位置，但刪除按鈕
  // 要對應完整陣列的真正idx(3跟1)，不能錯用filter後的index(1跟0)
  var del3 = postfillHtml.indexOf('RVeditFollowupDeleteEntry(3)');
  var del1 = postfillHtml.indexOf('RVeditFollowupDeleteEntry(1)');
  var del0 = postfillHtml.indexOf('RVeditFollowupDeleteEntry(0)');
  var del2 = postfillHtml.indexOf('RVeditFollowupDeleteEntry(2)');
  assert(del3 >= 0, '「填表後-3」(完整陣列idx=3)的刪除按鈕應該是RVeditFollowupDeleteEntry(3)，不能錯用filter後的index：' + postfillHtml);
  assert(del1 >= 0, '「填表後-1」(完整陣列idx=1)的刪除按鈕應該是RVeditFollowupDeleteEntry(1)');
  assert(del0 < 0 && del2 < 0, '不應該出現RVeditFollowupDeleteEntry(0)或(2)——那是filled:false那兩筆的位置，不應該被顯示或可以從這裡刪除');

  // 畫面新的排上面：填表後-3(idx3)應該在填表後-1(idx1)之前
  assert(del3 < del1, '畫面上新的(填表後-3)應該排在填表後-1前面，對應的刪除按鈕也要先出現');

  // 刪除idx=3那一筆（畫面上排最上面那筆），不應該呼叫RVstuEditSave()
  // （避免這個視窗裡其他還沒確認要存的欄位被意外一起存檔）
  sandbox._confirmReturn = true;
  sandbox.RVeditFollowupDeleteEntry(3);
  assert(sandbox._rvSaveCalled === 0, '刪除追蹤紀錄不應該連帶呼叫RVstuEditSave()存檔其他欄位');
  assert(sandbox._formFillRenderCalled2 >= 1 && sandbox._statusGridRenderCalled2 >= 1,
    '刪除後還是要重新呼叫RVformFillRender()/RVformStatusGridRender()，讓「列表檢視」「填單狀況一覽」恢復正確狀態');

  var fullListAfter = sandbox._rvGetFollowupList('27S1', xuKey);
  assert(fullListAfter.length === 3, '刪除後完整陣列應該剩3筆');
  assert(fullListAfter.filter(function(x){return x.note==='填表後-1';}).length===1,
    '另一筆filled:true(填表後-1)不應該被誤刪，應該還在：' + JSON.stringify(fullListAfter.map(function(x){return x.note;})));
  assert(sandbox._rvFollowupHasPostFill('27S1', xuKey) === true,
    '還剩一筆filled:true(填表後-1)，「已確認」狀態應該維持：' + sandbox._rvFollowupHasPostFill('27S1', xuKey));

  // 再刪掉最後一筆filled:true(填表後-1，完整陣列idx=1)——這時「已確認」
  // 才應該真正恢復成「未確認」
  sandbox.RVeditFollowupDeleteEntry(1);
  assert(sandbox._rvFollowupHasPostFill('27S1', xuKey) === false,
    '刪掉最後一筆filled:true的紀錄後，「已確認」應該恢復成「未確認」：' + sandbox._rvFollowupHasPostFill('27S1', xuKey));
  var fullListAfter2 = sandbox._rvGetFollowupList('27S1', xuKey);
  assert(fullListAfter2.length === 2 && fullListAfter2.every(function(x){return !x.filled;}),
    '最後應該只剩下兩筆filled:false(填表前)的紀錄：' + JSON.stringify(fullListAfter2));
})();

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
