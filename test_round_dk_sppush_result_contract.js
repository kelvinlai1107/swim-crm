// Round DK：_spPush()原本不管推送實際上成功、被雲端衝突擋下來、還是發生
// 一般錯誤，整個promise鏈永遠只會resolve(不會reject)、而且resolve的值
// 永遠是undefined——呼叫端完全無法分辨「真的推送成功」跟「被雲端新版本
// 擋下來、改成把雲端資料拉回來蓋掉本機」這兩種情況。
//
// 真實案例：Kelvin在26S3續報作業按「一鍵清空本季問卷回覆」，跳出「刪除
// 成功」，但重新整理頁面後資料又跑回來了。追出來：_spForceSync()
// (=_spPush(true))推送時剛好偵測到雲端有更新(remoteNewer，可能是
// SurveyCake webhook同時匯入新問卷)，被設計成把這次推送擋下來、改成把
// 雲端(還沒清空)的資料拉回來蓋掉本機，等於清空被悄悄還原——但呼叫端
// (RVclearAllSurveyData)的.then()永遠都會跑進成功分支，所以還是顯示
// 「已清空」。
//
// 修正：_spPush()把真正的結果(ok:true / {ok:false,reason:'conflict'} /
// {ok:false,reason:'error',...} / {ok:false,reason:'no_account'} /
// {ok:false,reason:'queued'})一路回傳出來，不再只是單純resolve(undefined)，
// 讓呼叫端可以依照真正的結果決定要顯示什麼訊息。這份測試用靜態原始碼比對
// 驗證這個回傳值的契約確實存在；RVclearAllSurveyData()依照這個契約分流
// 顯示正確訊息的行為，已經在test_round_bh_clear_survey.js裡用完整的
// sandbox行為測試驗證過。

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

const spPushSrc = extractFn('_spPush');

assert(/return Promise\.resolve\(\{ok:false,\s*reason:'no_account'\}\)/.test(spPushSrc),
  '尚未登入時，_spPush()要回傳{ok:false,reason:\'no_account\'}，不能是沒有任何資訊的resolve()');
assert(/return Promise\.resolve\(\{ok:false,\s*reason:'queued'\}\)/.test(spPushSrc),
  '推送已經在進行中、這次改排隊時，要回傳{ok:false,reason:\'queued\'}');
assert(/return\s*\{ok:true\}/.test(spPushSrc),
  '推送真正成功寫進SharePoint後，要回傳{ok:true}');
assert(/return\s*\{ok:false,\s*reason:'conflict'\}/.test(spPushSrc),
  '偵測到雲端有更新(remoteNewer)、改套用雲端版本時，要回傳{ok:false,reason:\'conflict\'}——這正是Kelvin案例的根因，\'已清空\'訊息原本不會知道發生了這件事');
assert(/return\s*\{ok:false,\s*reason:'error',\s*message:/.test(spPushSrc),
  '發生一般錯誤(非衝突)時，要回傳{ok:false,reason:\'error\',message:...}');

// 最後清理用的.then()要把前面catch分支回傳的result原封不動往外傳出去，
// 不能吃掉變成undefined（這是整個修正能生效的關鍵一步）
const finalThenMatch = /\.then\(function\(result\)\{\s*_spPushInFlight = false;[\s\S]*?return result;\s*\}\);\s*\}/.exec(spPushSrc);
assert(!!finalThenMatch, '_spPush()最後清理用的.then()要接住前面分支回傳的result，並且原封不動return出去，不能吃掉變成undefined');

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
