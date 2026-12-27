const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = parseInt(process.env.AIHUB_MOBILE_PORT || '17891', 10);
const CONFIG_PATH = path.join(process.env.APPDATA || '', 'muse-hub', 'musehub-config.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

function readHubConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf-8');
    const data = JSON.parse(raw);
    return {
      mcpPort: (data.mcp && data.mcp.port) || 17890,
      mcpToken: (data.mcp && data.mcp.token) || '',
      accounts: data.accounts || [],
      tasks: data.tasks || [],
    };
  } catch (err) {
    return { mcpPort: 17890, mcpToken: '', accounts: [], tasks: [], error: err.message };
  }
}

function callMcpTool(toolName, args = {}) {
  const cfg = readHubConfig();
  return new Promise((resolve) => {
    const payload = JSON.stringify({
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/call',
      params: { name: toolName, arguments: args },
    });

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: cfg.mcpPort,
        path: '/mcp',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          ...(cfg.mcpToken ? { Authorization: `Bearer ${cfg.mcpToken}` } : {}),
        },
        timeout: 20000,
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c.toString('utf-8')));
        res.on('end', () => {
          try {
            const j = JSON.parse(body);
            if (j.error) return resolve({ ok: false, error: j.error.message || JSON.stringify(j.error) });
            const text = j.result && j.result.content && j.result.content[0] && j.result.content[0].text;
            if (text) {
              try {
                return resolve({ ok: true, data: JSON.parse(text) });
              } catch {
                return resolve({ ok: true, data: text });
              }
            }
            resolve({ ok: true, data: j.result });
          } catch (e) {
            resolve({ ok: false, error: `解析 MCP 响应失败: ${e.message}` });
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: '连接 AIHUB 超时（请确认电脑上 AIHUB 已打开）' });
    });
    req.on('error', (err) => {
      resolve({ ok: false, error: `无法连接 AIHUB (${err.message})，请先打开电脑端 AIHUB` });
    });
    req.write(payload);
    req.end();
  });
}

function getLocalIps() {
  const ips = [];
  const ifaces = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(ifaces)) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) {
        ips.push({ name, ip: a.address });
      }
    }
  }
  return ips;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => (body += c.toString('utf-8')));
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

  if (url.pathname === '/api/overview' && req.method === 'GET') {
    const [statusRes, ledgerRes] = await Promise.all([
      callMcpTool('get_all_status', { platform: 'muse' }),
      callMcpTool('get_task_ledger', {}),
    ]);
    return sendJson(res, 200, {
      ok: true,
      hubOnline: statusRes.ok,
      statusError: statusRes.ok ? null : statusRes.error,
      accounts: statusRes.ok ? (statusRes.data.accounts || statusRes.data || []) : readHubConfig().accounts.filter((a) => a.platform === 'muse'),
      tasks: ledgerRes.ok ? (ledgerRes.data.tasks || ledgerRes.data || []) : readHubConfig().tasks,
      updatedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    });
  }

  if (url.pathname === '/api/reply' && req.method === 'GET') {
    const accountId = url.searchParams.get('accountId') || '';
    if (!accountId) return sendJson(res, 400, { ok: false, error: '缺少 accountId' });
    const r = await callMcpTool('read_latest_reply', { accountId });
    return sendJson(res, 200, r);
  }

  if (url.pathname === '/api/send' && req.method === 'POST') {
    const body = await readBody(req);
    const { accountIds, text, autoSubmit = true } = body;
    if (!Array.isArray(accountIds) || !accountIds.length || !String(text || '').trim()) {
      return sendJson(res, 400, { ok: false, error: '请选择目标账号并输入指令' });
    }
    const r =
      accountIds.length === 1
        ? await callMcpTool('send_prompt', { accountId: accountIds[0], text: String(text), autoSubmit: Boolean(autoSubmit) })
        : await callMcpTool('broadcast_prompt', { accountIds, text: String(text), autoSubmit: Boolean(autoSubmit) });
    return sendJson(res, 200, r);
  }

  if (url.pathname === '/api/probe-ips' && req.method === 'POST') {
    const r = await callMcpTool('probe_all_ips', { platform: 'muse' });
    return sendJson(res, 200, r);
  }

  let filePath = path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath)) {
    filePath = path.join(PUBLIC_DIR, 'index.html');
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n========================================');
  console.log('  AIHUB 手机遥控端 已启动');
  console.log('========================================');
  console.log(`  本机访问：http://127.0.0.1:${PORT}`);
  for (const it of getLocalIps()) {
    const tag = /tailscale/i.test(it.name) || it.ip.startsWith('100.') ? ' (Tailscale 远程)' : ` (${it.name})`;
    console.log(`  手机访问：http://${it.ip}:${PORT}${tag}`);
  }
  console.log('----------------------------------------');
  console.log('  安卓 Chrome 打开后点右上角「添加到主屏幕」');
  console.log('  即可作为独立全屏 App 使用！');
  console.log('========================================\n');
});
