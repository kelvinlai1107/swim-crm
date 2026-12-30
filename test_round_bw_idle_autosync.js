// Round BW：Kelvin反映畫面開著很久、沒切換分頁也沒做任何操作的話，資料不會
// 自動變新（_rvTabAutoSync只在切換分頁的當下才會觸發）。這裡測試新增的
// _spIdleAutoSyncTick()：固定每分鐘背景悄悄同步一次，只在分頁前景顯示時
// 執行，且停在劃位試排分頁時不強制重畫（避免打斷使用者手上的拖曳操作）。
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

function makeSandbox(activePageId) {
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox._pgEls = {
    'pg-formal': { style: { display: activePageId === 'pg-formal' ? '' : 'none' } },
    'pg-renewal': { style: { display: activePageId === 'pg-renewal' ? '' : 'none' } },
    'pg-classmgmt': { style: { display: activePageId === 'pg-classmgmt' ? '' : 'none' } }
  };
  sandbox.document = {
    hidden: false,
    querySelectorAll: function (sel) {
      if (sel === '[id^="pg-"]') {
        return Object.keys(sandbox._pgEls).map(function (id) {
          var el = sandbox._pgEls[id];
          el.id = id;
          return el;
        });
      }
      return [];
    }
  };
  sandbox._rvReloadCalled = 0;
  sandbox._rvRenderCalled = 0;
  sandbox._formalRenderCalled = 0;
  sandbox._rvReloadRawFromStorage = function () { sandbox._rvReloadCalled++; };
  sandbox._rvRenderCurrentTab = function () { sandbox._rvRenderCalled++; };
  sandbox.formalViewRender = function () { sandbox._formalRenderCalled++; };
  sandbox._rvTab = 'form';
  vm.createContext(sandbox);
  vm.runInContext(extractFn('_spIdleAutoSyncTick'), sandbox);
  return sandbox;
}

// 1) 同步模組沒載入（window._spQuietPull不是function）：直接return，不應拋錯
(function () {
  const sandbox = makeSandbox('pg-renewal');
  sandbox.window._spQuietPull = undefined;
  let threw = false;
  try { sandbox._spIdleAutoSyncTick(); } catch (e) { threw = true; }
  assert(!threw, '同步模組未載入時不應拋出例外');
  assert(sandbox._rvRenderCalled === 0, '同步模組未載入時不應呼叫任何重畫');
})();

// 2) 分頁在背景（document.hidden=true）：不應呼叫 _spQuietPull
(function () {
  const sandbox = makeSandbox('pg-renewal');
  let pullCalled = 0;
  sandbox.window._spQuietPull = function () { pullCalled++; return Promise.resolve(); };
  sandbox.document.hidden = true;
  sandbox._spIdleAutoSyncTick();
  assert(pullCalled === 0, '分頁切到背景時不應呼叫_spQuietPull，避免浪費API呼叫');
})();

// 3) 前景顯示、目前在「續報作業」頁且分頁是 form（非劃位試排）：同步完成後
//    應重新載入資料並重畫目前分頁
(function (done) {
  const sandbox = makeSandbox('pg-renewal');
  sandbox.window._spQuietPull = function () { return Promise.resolve(); };
  sandbox._rvTab = 'form';
  sandbox._spIdleAutoSyncTick();
  setImmediate(function () {
    assert(sandbox._rvReloadCalled === 1, '續報作業頁(非劃位試排)：同步完成後應重新載入localStorage資料');
    assert(sandbox._rvRenderCalled === 1, '續報作業頁(非劃位試排)：同步完成後應重畫目前分頁');
    done();
  });
})(function () {
  // 4) 前景顯示、目前在「續報作業」頁且停在「劃位試排」分頁：資料要悄悄更新，
  //    但不應強制重畫（避免打斷使用者手上拖曳中的操作）
  (function (done2) {
    const sandbox = makeSandbox('pg-renewal');
    sandbox.window._spQuietPull = function () { return Promise.resolve(); };
    sandbox._rvTab = 'trial';
    sandbox._spIdleAutoSyncTick();
    setImmediate(function () {
      assert(sandbox._rvReloadCalled === 1, '劃位試排分頁：資料仍應悄悄更新進localStorage');
      assert(sandbox._rvRenderCalled === 0, '劃位試排分頁：不應強制重畫畫面，避免打斷拖曳中的操作');
      done2();
    });
  })(function () {
    // 5) 前景顯示、目前在「正式生」頁：同步完成後應呼叫formalViewRender
    (function (done3) {
      const sandbox = makeSandbox('pg-formal');
      sandbox.window._spQuietPull = function () { return Promise.resolve(); };
      sandbox._spIdleAutoSyncTick();
      setImmediate(function () {
        assert(sandbox._formalRenderCalled === 1, '正式生頁：同步完成後應呼叫formalViewRender重畫');
        assert(sandbox._rvRenderCalled === 0, '正式生頁：不應呼叫續報作業的重畫函式');
        done3();
      });
    })(function () {
      // 6) 前景顯示、目前在其他頁（例如班級管理）：不應呼叫任何已知的重畫函式
      //    （資料仍會悄悄更新進localStorage，只是這裡沒有特別去重畫哪個畫面）
      (function (done4) {
        const sandbox = makeSandbox('pg-classmgmt');
        sandbox.window._spQuietPull = function () { return Promise.resolve(); };
        sandbox._spIdleAutoSyncTick();
        setImmediate(function () {
          assert(sandbox._rvRenderCalled === 0, '其他頁面：不應呼叫續報作業的重畫函式');
          assert(sandbox._formalRenderCalled === 0, '其他頁面：不應呼叫正式生的重畫函式');
          done4();
        });
      })(function () {
        console.log(passed + ' passed, ' + failed + ' failed');
        process.exit(failed ? 1 : 0);
      });
    });
  });
});
