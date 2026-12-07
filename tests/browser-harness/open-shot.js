/**
 * 打开任意 URL 并截图：node open-shot.js <url> <out.png> [width] [height]
 * 仅用于独立测试实例（必须存在 .test-instance.json）。
 */
const fs = require('fs');
const path = require('path');
const MARKER = path.join(__dirname, '.test-instance.json');
const meta = JSON.parse(fs.readFileSync(MARKER, 'utf8').replace(/^\uFEFF/, ''));
const PORT = meta.port || 9223;
const url = process.argv[2];
const out = process.argv[3] || 'page.png';
const width = Number(process.argv[4] || 360);
const height = Number(process.argv[5] || 760);
const scrollSelector = process.argv[6] || '';

(async () => {
  const created = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
  const ws = new WebSocket(created.webSocketDebuggerUrl);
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
  await send('Page.enable', {});
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
  await new Promise((r) => setTimeout(r, 1500));
  if (scrollSelector) {
    await send('Runtime.evaluate', {
      expression: `(() => { const el = document.querySelector(${JSON.stringify(scrollSelector)}); if (el) el.scrollIntoView({ block: 'center' }); return !!el; })()`,
      returnByValue: true
    });
    await new Promise((r) => setTimeout(r, 300));
  }
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(r.result.data, 'base64'));
  console.log('saved ' + out + ' (' + Math.round(fs.statSync(out).size / 1024) + ' KB)');
  ws.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
