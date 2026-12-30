(function initAihubMobile() {
  const STORE_KEY = 'aihub_mobile_state_v1';
  const $ = (id) => document.getElementById(id);

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        return {
          skin: raw.skin || 'warm',
          accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
          ledger: Array.isArray(raw.ledger) ? raw.ledger : [],
          notes: Array.isArray(raw.notes) ? raw.notes : [],
          chats: raw.chats && typeof raw.chats === 'object' ? raw.chats : {},
        };
      }
    } catch {}
    return {
      skin: 'warm',
      accounts: [],
      ledger: [],
      notes: [
        { id: 'n_demo', title: '30s 竖屏爆款脚本模板', body: '前3秒强钩子 + 中段3个核心卖点 + 结尾引导互动。', ts: Date.now() },
      ],
      chats: {},
    };
  }

  let state = loadState();
  let editingAcctId = null;
  let activeChatAcctId = null;
  const selectedSubs = new Set();

  function getMuseWebView() {
    return window.Capacitor?.Plugins?.MuseWebView || null;
  }

  function updateLoginGate() {
    const gate = $('loginGate');
    if (!gate) return;
    gate.classList.toggle('hidden', state.accounts.length > 0);
  }

  function updateModalCookieStatus(cookieVal) {
    const el = $('modalCookieStatus');
    if (!el) return;
    const hasCookie = Boolean(String(cookieVal || '').trim());
    el.textContent = hasCookie ? '✅ 已获取 Muse 登录态（可直接对话与同步额度）' : '尚未获取登录态，点击上方按钮登录 Muse';
    el.classList.toggle('is-ready', hasCookie);
  }

  function saveState() {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  }

  function applySkin(skin) {
    state.skin = skin === 'dark' ? 'dark' : 'warm';
    if (state.skin === 'dark') document.documentElement.setAttribute('data-skin', 'dark');
    else document.documentElement.removeAttribute('data-skin');
    saveState();
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function normalizeCookieHeader(raw) {
    const t = String(raw || '').trim();
    if (!t) return '';
    if (/^cookie\s*:/i.test(t)) return t.replace(/^cookie\s*:/i, '').trim();
    if (t.includes('=')) return t;
    return `hatch_sess=${t}`;
  }

  async function nativeFetch(url, options = {}) {
    const capHttp = window.Capacitor?.Plugins?.CapacitorHttp;
    if (capHttp && typeof capHttp.request === 'function') {
      const res = await capHttp.request({
        url,
        method: options.method || 'GET',
        headers: options.headers || {},
        data: options.body,
      });
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        text: async () => (typeof res.data === 'string' ? res.data : JSON.stringify(res.data || '')),
      };
    }
    return fetch(url, options);
  }

  async function syncMuseQuota(acct) {
    const cookieHdr = normalizeCookieHeader(acct.cookie);
    if (!cookieHdr) {
      showToast(`${acct.name} 未填写 Cookie，无法直连查额度`);
      return false;
    }
    try {
      const res = await nativeFetch('https://muse.ai/settings/subscription', {
        method: 'GET',
        headers: {
          Cookie: cookieHdr,
          Accept: 'text/html,application/xhtml+xml,*/*',
          Referer: 'https://muse.ai/',
        },
      });
      const txt = await res.text();
      const remM = txt.match(/剩余\s*([\d.]+\s*(?:亿|万)?)/);
      const pctM = txt.match(/percentUsed["']?\s*:\s*([\d.]+)/);
      if (remM) acct.quotaRemainText = `剩余 ${remM[1].replace(/\s+/g, '')}`;
      if (pctM) acct.quotaPct = `可用 ${Math.max(0, Math.min(100, Math.round(100 - Number(pctM[1]))))}%`;
      if (!remM && !pctM) {
        acct.quotaRemainText = res.ok ? '已连通' : `HTTP ${res.status}`;
      }
      saveState();
      renderAccounts();
      return true;
    } catch (e) {
      showToast(`同步失败：${e.message || '网络异常'}`);
      return false;
    }
  }

  function renderAccounts() {
    updateLoginGate();
    const q = ($('acctSearch')?.value || '').trim().toLowerCase();
    const list = state.accounts.filter((a) => !q || `${a.name} ${a.region} ${a.note}`.toLowerCase().includes(q));
    $('acctCount').textContent = `${state.accounts.length} 号`;
    const box = $('acctList');
    if (!list.length) {
      box.innerHTML = `<div class="card"><div class="muted" style="text-align:center;padding:16px 0;">暂无匹配账号，点击右上角「＋」添加</div></div>`;
      return;
    }
    box.innerHTML = list.map((a) => `
      <div class="acct-card" data-open-chat="${esc(a.id)}">
        <div class="acct-top">
          <span class="acct-name">${esc(a.name)}</span>
          <button type="button" class="icon-btn" data-edit-acct="${esc(a.id)}" title="编辑">✎</button>
        </div>
        <div class="acct-badges">
          <span class="badge">${esc(a.region || '默认')}</span>
          <span class="badge ok">${esc(a.quotaPct || '可用 100%')}</span>
          <span class="badge">${esc(a.quotaRemainText || '待同步')}</span>
        </div>
        ${a.note ? `<div class="muted">${esc(a.note)}</div>` : ''}
        <div class="acct-footer">
          <span class="muted">${a.cookie ? '已登录 Muse' : '未登录'}</span>
          <button type="button" class="btn-chat-enter" data-open-chat="${esc(a.id)}">进入对话 →</button>
        </div>
      </div>
    `).join('');
  }

  function renderDispatch() {
    const chips = $('dispatchChips');
    chips.innerHTML = state.accounts.map((a) => `
      <button type="button" class="chip ${selectedSubs.has(a.id) ? 'is-on' : ''}" data-pick-sub="${esc(a.id)}">${esc(a.name)}</button>
    `).join('');
    $('dispatchSelCount').textContent = `已选 ${selectedSubs.size} 个副号`;
    $('ledgerCount').textContent = `${state.ledger.length} 条`;
    const lbox = $('ledgerList');
    if (!state.ledger.length) {
      lbox.innerHTML = `<div class="muted" style="text-align:center;padding:12px 0;">暂无选题台账，上方拆单后会自动查重登记</div>`;
      return;
    }
    lbox.innerHTML = state.ledger.slice(0, 40).map((item) => `
      <div class="acct-card" style="padding:10px 12px;">
        <div class="acct-top">
          <strong style="font-size:13.5px;">${esc(item.topic)}</strong>
          <button type="button" class="badge ${item.done ? 'ok' : ''}" data-toggle-ledger="${esc(item.id)}">${item.done ? '已完成' : '进行中'}</button>
        </div>
        <div class="muted">执行号：${esc(item.acctName)} · ${new Date(item.ts).toLocaleString()}</div>
      </div>
    `).join('');
  }

  function renderNotes() {
    const box = $('noteList');
    if (!state.notes.length) {
      box.innerHTML = `<div class="card"><div class="muted" style="text-align:center;">暂无笔记</div></div>`;
      return;
    }
    box.innerHTML = state.notes.map((n) => `
      <div class="card">
        <div class="card-hdr">
          <strong>${esc(n.title)}</strong>
          <button type="button" class="icon-btn" data-del-note="${esc(n.id)}">🗑</button>
        </div>
        <div style="font-size:13.5px;white-space:pre-wrap;color:var(--text-2);">${esc(n.body)}</div>
      </div>
    `).join('');
  }

  function renderChat() {
    const acct = state.accounts.find((a) => a.id === activeChatAcctId);
    if (!acct) return;
    $('chatAcctName').textContent = acct.name;
    $('chatAcctQuota').textContent = `${acct.quotaPct || '可用 100%'} · ${acct.quotaRemainText || '待同步'}`;
    const msgs = state.chats[acct.id] || [];
    const log = $('chatLog');
    if (!msgs.length) {
      log.innerHTML = `<div class="muted" style="text-align:center;margin-top:24px;">已就绪，输入指令即可记录或发送给 ${esc(acct.name)}</div>`;
      return;
    }
    log.innerHTML = msgs.map((m) => `<div class="bubble ${m.role === 'me' ? 'me' : 'bot'}">${esc(m.text)}</div>`).join('');
    log.scrollTop = log.scrollHeight;
  }

  function openAcctModal(id = null) {
    editingAcctId = id;
    const acct = id ? state.accounts.find((a) => a.id === id) : null;
    $('acctModalTitle').textContent = acct ? `编辑 ${acct.name}` : '新增 Muse 账号';
    $('fName').value = acct?.name || '';
    $('fRegion').value = acct?.region || '';
    $('fCookie').value = acct?.cookie || '';
    $('fNote').value = acct?.note || '';
    const details = $('cookieDetails');
    if (details) details.open = false;
    updateModalCookieStatus(acct?.cookie || '');
    $('btnDelAcct').classList.toggle('hidden', !acct);
    $('acctModal').classList.remove('hidden');
  }

  async function openRealMuseChat(acct) {
    if (!acct) return;
    const plugin = getMuseWebView();
    if (plugin && typeof plugin.openChat === 'function') {
      try {
        const res = await plugin.openChat({
          accountId: acct.id,
          title: acct.name,
          url: acct.url || 'https://muse.ai',
          cookie: acct.cookie || '',
        });
        if (res && res.cookie && res.cookie !== acct.cookie) {
          acct.cookie = res.cookie;
          saveState();
          renderAccounts();
        }
      } catch (e) {
        showToast(`打开 Muse 对话失败：${e?.message || '请重试'}`);
      }
      return;
    }
    activeChatAcctId = acct.id;
    $('chatDrawer').classList.remove('hidden');
    renderChat();
  }

  async function handleImportJsonFile(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (Array.isArray(data.accounts)) {
        const imported = data.accounts.map((a, i) => ({
          id: a.id || ('imp_' + Date.now() + '_' + i),
          name: a.name || `账号-${i + 1}`,
          region: a.lastRegion || a.region || '默认',
          url: a.url || 'https://muse.ai',
          cookie: a.cookie || '',
          quotaPct: a.quotaPct || '可用 100%',
          quotaRemainText: a.quotaRemainText || '待同步',
          note: a.note || '',
        }));
        state.accounts = imported;
        if (Array.isArray(data.ledger)) state.ledger = data.ledger;
        if (Array.isArray(data.notes)) state.notes = data.notes;
        saveState();
        renderAccounts();
        showToast(`✅ 已导入 ${imported.length} 个账号`);
      } else {
        showToast('未识别到 accounts 列表');
      }
    } catch {
      showToast('JSON 格式解析失败');
    }
  }

  // Tab switching
  document.querySelectorAll('.tab-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.tab-item').forEach((b) => b.classList.toggle('is-active', b === btn));
      document.querySelectorAll('.view').forEach((v) => v.classList.toggle('is-active', v.id === `view-${tab}`));
      if (tab === 'dispatch') renderDispatch();
      if (tab === 'notes') renderNotes();
    });
  });

  $('acctSearch')?.addEventListener('input', renderAccounts);
  $('btnAddAcct')?.addEventListener('click', () => openAcctModal(null));
  $('btnCloseModal')?.addEventListener('click', () => $('acctModal').classList.add('hidden'));
  $('fCookie')?.addEventListener('input', (e) => updateModalCookieStatus(e.target.value));

  $('btnGateLogin')?.addEventListener('click', async () => {
    const plugin = getMuseWebView();
    if (!plugin || typeof plugin.openLogin !== 'function') {
      showToast('当前非 Android 原生环境，请导入 JSON 配置');
      return;
    }
    const newId = 'acct_' + Date.now();
    try {
      const res = await plugin.openLogin({ accountId: newId, url: 'https://muse.ai' });
      if (res && res.ok && res.cookie) {
        const acct = {
          id: newId,
          name: `Muse-${state.accounts.length + 1}`,
          region: '默认',
          url: 'https://muse.ai',
          cookie: res.cookie,
          quotaPct: '同步中...',
          quotaRemainText: '待同步',
          note: '',
        };
        state.accounts.push(acct);
        saveState();
        renderAccounts();
        showToast('✅ 登录成功，正在同步额度...');
        syncMuseQuota(acct);
      } else if (res && res.ok) {
        showToast('未检测到有效登录 Cookie，请确认已完成登录');
      }
    } catch (e) {
      showToast(`登录已取消或失败：${e?.message || ''}`);
    }
  });

  $('fileGateImportJson')?.addEventListener('change', async (e) => {
    await handleImportJsonFile(e.target.files?.[0]);
    e.target.value = '';
  });

  $('btnModalWebLogin')?.addEventListener('click', async () => {
    const plugin = getMuseWebView();
    if (!plugin || typeof plugin.openLogin !== 'function') {
      showToast('当前非 Android 原生环境，可展开下方高级选项粘贴 Cookie');
      const details = $('cookieDetails');
      if (details) details.open = true;
      return;
    }
    const accountId = editingAcctId || ('acct_' + Date.now());
    try {
      const res = await plugin.openLogin({ accountId, url: 'https://muse.ai' });
      if (res && res.ok && res.cookie) {
        $('fCookie').value = res.cookie;
        updateModalCookieStatus(res.cookie);
        if (!$('fName').value.trim()) {
          $('fName').value = `Muse-${state.accounts.length + 1}`;
        }
        showToast('✅ 已获取 Muse 登录态');
      } else if (res && res.ok) {
        showToast('未检测到有效 Cookie，请重试');
      }
    } catch (e) {
      showToast(`登录已取消或失败：${e?.message || ''}`);
    }
  });

  $('btnSaveAcct')?.addEventListener('click', () => {
    const name = $('fName').value.trim();
    if (!name) return showToast('请填写账号名称');
    let savedAcct = null;
    if (editingAcctId) {
      const a = state.accounts.find((x) => x.id === editingAcctId);
      if (a) {
        a.name = name;
        a.region = $('fRegion').value.trim();
        a.cookie = $('fCookie').value.trim();
        a.note = $('fNote').value.trim();
        savedAcct = a;
      }
    } else {
      savedAcct = {
        id: 'acct_' + Date.now(),
        name,
        region: $('fRegion').value.trim() || '默认',
        url: 'https://muse.ai',
        cookie: $('fCookie').value.trim(),
        note: $('fNote').value.trim(),
        quotaPct: '可用 100%',
        quotaRemainText: '待同步',
      };
      state.accounts.push(savedAcct);
    }
    saveState();
    $('acctModal').classList.add('hidden');
    renderAccounts();
    showToast('✅ 账号已保存');
    if (savedAcct && savedAcct.cookie) {
      syncMuseQuota(savedAcct);
    }
  });

  $('btnDelAcct')?.addEventListener('click', () => {
    if (!editingAcctId) return;
    state.accounts = state.accounts.filter((a) => a.id !== editingAcctId);
    saveState();
    $('acctModal').classList.add('hidden');
    renderAccounts();
    showToast('已删除账号');
  });

  $('acctList')?.addEventListener('click', (e) => {
    const editBtn = e.target.closest('[data-edit-acct]');
    if (editBtn) {
      e.stopPropagation();
      openAcctModal(editBtn.dataset.editAcct);
      return;
    }
    const card = e.target.closest('[data-open-chat]');
    if (card) {
      const acct = state.accounts.find((a) => a.id === card.dataset.openChat);
      if (acct) openRealMuseChat(acct);
    }
  });

  $('btnChatBack')?.addEventListener('click', () => $('chatDrawer').classList.add('hidden'));
  $('btnChatQuota')?.addEventListener('click', async () => {
    const acct = state.accounts.find((a) => a.id === activeChatAcctId);
    if (acct) {
      showToast('正在同步额度...');
      await syncMuseQuota(acct);
      renderChat();
    }
  });
  $('btnSyncAll')?.addEventListener('click', async () => {
    const withCookie = state.accounts.filter((a) => a.cookie);
    if (!withCookie.length) return showToast('请先在账号里填写 Cookie 后再同步');
    showToast(`正在同步 ${withCookie.length} 个账号额度...`);
    for (const a of withCookie) await syncMuseQuota(a);
    showToast('✅ 额度同步完成');
  });

  $('btnChatSend')?.addEventListener('click', () => {
    const text = $('chatInput').value.trim();
    if (!text || !activeChatAcctId) return;
    if (!state.chats[activeChatAcctId]) state.chats[activeChatAcctId] = [];
    state.chats[activeChatAcctId].push({ role: 'me', text, ts: Date.now() });
    $('chatInput').value = '';
    saveState();
    renderChat();
  });

  $('btnPickNote')?.addEventListener('click', () => {
    if (!state.notes.length) return showToast('笔记本为空');
    const latest = state.notes[0];
    $('chatInput').value = ($('chatInput').value ? $('chatInput').value + '\n' : '') + latest.body;
    showToast(`已引用笔记：${latest.title}`);
  });

  $('dispatchChips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-pick-sub]');
    if (!chip) return;
    const id = chip.dataset.pickSub;
    if (selectedSubs.has(id)) selectedSubs.delete(id);
    else selectedSubs.add(id);
    renderDispatch();
  });

  $('btnSelectAllSubs')?.addEventListener('click', () => {
    if (selectedSubs.size === state.accounts.length) selectedSubs.clear();
    else state.accounts.forEach((a) => selectedSubs.add(a.id));
    renderDispatch();
  });

  $('btnRunDispatch')?.addEventListener('click', () => {
    const lines = $('dispatchInput').value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const targets = state.accounts.filter((a) => selectedSubs.has(a.id));
    if (!lines.length) return showToast('请先输入至少 1 行选题');
    if (!targets.length) return showToast('请先勾选目标 Muse 副号');
    const existingTopics = new Set(state.ledger.map((x) => x.topic.toLowerCase()));
    let added = 0, skipped = 0;
    lines.forEach((topic, idx) => {
      if (existingTopics.has(topic.toLowerCase())) { skipped++; return; }
      const acct = targets[idx % targets.length];
      state.ledger.unshift({ id: 'lg_' + Date.now() + '_' + idx, topic, acctId: acct.id, acctName: acct.name, done: false, ts: Date.now() });
      existingTopics.add(topic.toLowerCase());
      added++;
    });
    $('dispatchInput').value = '';
    saveState();
    renderDispatch();
    showToast(`✅ 已拆单登记 ${added} 条${skipped ? `（拦截撞车 ${skipped} 条）` : ''}`);
  });

  $('ledgerList')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-toggle-ledger]');
    if (!btn) return;
    const item = state.ledger.find((x) => x.id === btn.dataset.toggleLedger);
    if (item) { item.done = !item.done; saveState(); renderDispatch(); }
  });

  $('btnSaveNote')?.addEventListener('click', () => {
    const title = $('noteTitle').value.trim();
    const body = $('noteBody').value.trim();
    if (!title || !body) return showToast('请填写标题和正文');
    state.notes.unshift({ id: 'n_' + Date.now(), title, body, ts: Date.now() });
    $('noteTitle').value = '';
    $('noteBody').value = '';
    saveState();
    renderNotes();
    showToast('✅ 已存入笔记本');
  });

  $('noteList')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-del-note]');
    if (!btn) return;
    state.notes = state.notes.filter((n) => n.id !== btn.dataset.delNote);
    saveState();
    renderNotes();
  });

  document.querySelectorAll('[data-set-skin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applySkin(btn.dataset.setSkin);
      showToast(state.skin === 'dark' ? '已切换深空钛暗主题' : '已切换暖米白护眼主题');
    });
  });

  $('btnExportJson')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `aihub-mobile-backup-${Date.now()}.json`;
    a.click();
    showToast('✅ 已导出备份 JSON');
  });

  $('fileImportJson')?.addEventListener('change', async (e) => {
    await handleImportJsonFile(e.target.files?.[0]);
    e.target.value = '';
  });

  applySkin(state.skin);
  renderAccounts();
})();
