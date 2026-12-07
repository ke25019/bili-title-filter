const fs = require('fs');
const path = require('path');
const MARKER = path.join(__dirname, '.test-instance.json');
const meta = JSON.parse(fs.readFileSync(MARKER, 'utf8').replace(/^\uFEFF/, ''));
const PORT = meta.port || 9223;

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const pages = list.filter((t) => t.type === 'page');
  const page = pages.find((t) => /bilibili\.com/.test(t.url)) || pages[0];
  if (!page) { console.log('NO_TARGET'); process.exit(1); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const send = (method, params) => new Promise((resolve) => {
    const myId = ++id;
    const h = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id === myId) { ws.removeEventListener('message', h); resolve(msg); }
    };
    ws.addEventListener('message', h);
    ws.send(JSON.stringify({ id: myId, method, params }));
  });
  await send('Page.reload', { ignoreCache: true });
  await new Promise((r) => setTimeout(r, 9000));
  const r = await send('Runtime.evaluate', {
    expression: `({url:location.href, bfLoaded:!!window.__BF_CONTENT_LOADED__, version:document.documentElement.dataset.bfVersion||null, htmlClass:document.documentElement.className})`,
    returnByValue: true
  });
  console.log(JSON.stringify(r.result && r.result.result ? r.result.result.value : r, null, 2));
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
