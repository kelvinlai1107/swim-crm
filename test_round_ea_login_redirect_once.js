// Round EA：登入初始化整個檔案只能有一份，而且重新整理時要等雲端權限名單
//
// Kelvin反映iPhone(Chrome)登入CRM，帳密認證完又跳回登入頁，同事的Mac也一樣。
// 原因：index.html裡有兩段一樣的window load登入初始化，第二段會把第一段正在
// 處理的整頁導向登入狀態清掉(state_not_found)。
const fs = require('fs');
const vm = require('vm');
const html = fs.readFileSync(process.argv[2] || (__dirname + '/index.html'), 'utf8');
let passed = 0, failed = 0;
function assert(cond, msg) { if (cond) passed++; else { failed++; console.log('FAIL: ' + msg); } }

assert(html.split('new msal.PublicClientApplication({').length - 1 === 1, 'PublicClientApplication只能建立一次');
assert(html.split('_msalApp.handleRedirectPromise()').length - 1 === 1, 'handleRedirectPromise只能呼叫一次');

const s = html.search(/window\.addEventListener\("load", function\(\)\{\s*_msalApp = new msal/);
const m = /\r?\n\}\);\r?\n/.exec(html.slice(s));
const code = html.slice(s, s + m.index + m[0].length);

function run(resp, accounts) {
  const cls = {};
  const el = (id) => ({ classList: { add: (c) => { cls[id] = true; }, remove: (c) => { cls[id] = false; } } });
  const sb = { applied: 0, console: console, MSAL_CLIENT_ID: 'c', MSAL_TENANT_ID: 't', MSAL_REDIRECT: 'r', _msalEmail: '', _msalName: '',
    document: { getElementById: el }, sessionStorage: {},
    getUserRole: () => 'none', // 內建預設名單裡沒有這個人
    msal: { PublicClientApplication: function () { this.handleRedirectPromise = () => Promise.resolve(resp); this.getAllAccounts = () => accounts; } } };
  sb.window = sb;
  sb.msalApplyAccess = () => { sb.applied++; };
  sb.addEventListener = (n, f) => f();
  vm.createContext(sb); vm.runInContext(code, sb);
  return new Promise((r) => setTimeout(() => r({ sb, cls }), 10));
}
(async () => {
  const acc = { username: 'New@Example.test', name: 'N' };
  let r = await run({ account: acc }, [acc]);
  assert(r.sb.applied === 1 && !r.cls['msal-login-screen'], '認證完導回來要直接進入系統');
  r = await run(null, [acc]);
  assert(r.sb.applied === 1 && r.sb._msalEmail === 'new@example.test' && !r.cls['msal-login-screen'],
    '已登入、但只在雲端權限名單裡的帳號，重新整理不能直接跳回登入頁');
  r = await run(null, []);
  assert(r.sb.applied === 0 && r.cls['msal-login-screen'] === true, '沒登入過的要顯示登入頁');
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
