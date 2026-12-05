'use strict';
/* Fokus – grensesnittet. Snakker med vakten via /api/*. Ingen eksterne biblioteker. */
(() => {
  // ================================================================== Hjelpere
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const DAY_KEYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const DAY_LBL = ['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn'];
  const DAYS_SHORT = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

  const fmtTime = (d) => { d = new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const fmtDate = (d) => { d = new Date(d); return `${d.getDate()}. ${MONTHS[d.getMonth()]}`; };
  function fmtDayTime(d) {
    d = new Date(d);
    const now = new Date(), tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
    if (sameDay(d, now)) return `i dag ${fmtTime(d)}`;
    if (sameDay(d, tomorrow)) return `i morgen ${fmtTime(d)}`;
    return `${DAYS_SHORT[d.getDay()]} ${fmtTime(d)}`;
  }
  function fmtMin(m) {
    m = Math.round(m || 0);
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} t ${r} min` : `${h} t`;
  }
  const fmtHours = (m) => (m / 60).toFixed(m >= 600 ? 0 : 1).replace('.', ',');
  function fmtClock(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }
  const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const xpPreview = (min, strict, attempts = 0) => Math.round(min * (strict ? 1.2 : 1) * (attempts === 0 && min >= 25 ? 1.1 : 1));
  const flowersPreview = (min, attempts = 0) => Math.max(1, Math.round(min / 15)) + (attempts === 0 && min >= 25 ? 1 : 0);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  // ================================================================== Ikoner
  const P = {
    focus: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 2M9.5 3h5"/>',
    meadow: '<path d="M12 21v-7"/><ellipse cx="12" cy="6" rx="1.7" ry="2.3"/><ellipse cx="15.2" cy="9.2" rx="2.3" ry="1.7"/><ellipse cx="12" cy="12.4" rx="1.7" ry="2.3"/><ellipse cx="8.8" cy="9.2" rx="2.3" ry="1.7"/><path d="M12 18c-2.6 0-4.3-1.5-4.8-3.6 2.3 0 4 1.1 4.8 3.6ZM12 17c2.2 0 3.7-1.2 4.1-3-2.1 0-3.5.9-4.1 3Z"/>',
    shield: '<path d="M12 3.2 19 6v5.6c0 4.2-2.9 7.6-7 8.9-4.1-1.3-7-4.7-7-8.9V6l7-2.8Z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
    chart: '<path d="M4 20V11M10 20V5M16 20v-7M3 20.5h18"/>',
    settings: '<circle cx="12" cy="12" r="2.8"/><path d="M12 3.2l1.3 2.4 2.7-.7.7 2.7 2.4 1.3-1.4 2.4 1.4 2.4-2.4 1.3-.7 2.7-2.7-.7L12 20.8l-1.3-2.4-2.7.7-.7-2.7-2.4-1.3L6.3 12 4.9 9.6l2.4-1.3.7-2.7 2.7.7L12 3.2Z"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    flame: '<path d="M12 21c3.9 0 6.5-2.6 6.5-6.3 0-3.2-2-5.5-3.6-7.2-.3 1.8-1.2 3-2.4 3.5.3-3.1-1-5.8-3.3-8 .1 3-1.6 4.9-3 6.6C5 11.1 5.5 12.8 5.5 14.7 5.5 18.4 8.1 21 12 21Z"/>',
    coin: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.8"/>',
    star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9Z"/>',
    play: '<path d="M8 5.5v13l10.5-6.5Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    chevron: '<path d="m9.5 6 6 6-6 6"/>',
    edit: '<path d="M4.5 19.5h4l10-10-4-4-10 10v4ZM13 7l4 4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15ZM5 19.5A1.5 1.5 0 0 0 6.5 21H19"/>',
    leaf: '<path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15M5 19l7-7"/>',
    sparkle: '<path d="M12 3c.8 4.6 2.4 6.2 7 7-4.6.8-6.2 2.4-7 7-.8-4.6-2.4-6.2-7-7 4.6-.8 6.2-2.4 7-7Z"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.4 3.5 5.2 3.5 8.5s-1 6.1-3.5 8.5c-2.5-2.4-3.5-5.2-3.5-8.5s1-6.1 3.5-8.5Z"/>',
    app: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 8.5h17"/>',
    download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
    power: '<path d="M12 3.5V12M7 6.2a7.5 7.5 0 1 0 10 0"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5l1.5-2ZM10 20.5a2 2 0 0 0 4 0"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    trash: '<path d="M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l1 13.5h9l1-13.5"/>',
    users: '<circle cx="9" cy="8.5" r="3.3"/><path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5M16 5.5a3 3 0 0 1 0 6M18 14.6c1.7.6 2.7 2.2 3 4.9"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="m16 10.5 5-3v9l-5-3"/>',
    game: '<path d="M7 8h10a4 4 0 0 1 4 4.5l-.5 3.5a2.5 2.5 0 0 1-4.4 1.2L14.5 15h-5l-1.6 2.2A2.5 2.5 0 0 1 3.5 16L3 12.5A4 4 0 0 1 7 8ZM7.5 11v3M6 12.5h3M15.5 12.5h.01M17.5 11h.01"/>',
    news: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M7 9h6M7 12h10M7 15h10"/>',
    cart: '<path d="M3 4h2.5l2 11h10l2-7.5H7"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="16.5" cy="19" r="1.3"/>',
    chat: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V17A2.5 2.5 0 0 1 4 14.5v-8Z"/>',
    pause: '<path d="M9 6v12M15 6v12"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
    warn: '<path d="M12 4 21 19.5H3L12 4ZM12 10v4.5M12 17h.01"/>',
  };
  const icon = (name, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}">${P[name] || P.star}</svg>`;

  const ACH_ICON = {
    'forste-okt': 'leaf', 'ti-okter': 'check', 'femti-okter': 'check', 'hundre-okter': 'star',
    'ti-timer': 'clock', 'femti-timer': 'clock', 'hundre-timer': 'clock',
    'streak-3': 'flame', 'streak-7': 'flame', 'streak-30': 'flame', 'streak-100': 'flame',
    dypdykk: 'focus', maraton: 'focus', pugghelt: 'book', standhaftig: 'lock', urokkelig: 'shield',
    morgenfugl: 'sun', nattugle: 'moon', helgekriger: 'calendar',
    'forste-funn': 'search', botaniker: 'meadow', herbarium: 'book', 'blomster-100': 'meadow', 'blomster-500': 'sparkle',
  };

  // ================================================================== Data og forhåndsvalg
  const LIST_ICONS = ['🎯', '📵', '🎮', '📺', '💬', '📰', '🛒', '🎵', '🧠', '📚', '🚫', '⚡', '🌙', '🌿'];
  const PRESETS = [
    { key: 'Sosiale medier', icon: 'users', emoji: '📵', sites: ['facebook.com', 'instagram.com', 'tiktok.com', 'snapchat.com', 'x.com', 'twitter.com', 'reddit.com', 'linkedin.com', 'pinterest.com', 'threads.net', 'bsky.app'], apps: [] },
    { key: 'Video', icon: 'video', emoji: '📺', sites: ['youtube.com', 'netflix.com', 'twitch.tv', 'disneyplus.com', 'max.com', 'primevideo.com', 'viaplay.no', 'tv.nrk.no', 'tv2.no'], apps: ['Netflix'] },
    { key: 'Spill', icon: 'game', emoji: '🎮', sites: ['store.steampowered.com', 'steamcommunity.com', 'epicgames.com', 'chess.com', 'lichess.org', 'roblox.com', 'poki.com'], apps: ['steam', 'EpicGamesLauncher', 'Battle.net', 'RiotClientServices', 'LeagueClient'] },
    { key: 'Nyheter', icon: 'news', emoji: '📰', sites: ['vg.no', 'dagbladet.no', 'nrk.no', 'aftenposten.no', 'e24.no', 'nettavisen.no'], apps: [] },
    { key: 'Shopping', icon: 'cart', emoji: '🛒', sites: ['finn.no', 'amazon.com', 'komplett.no', 'elkjop.no', 'temu.com', 'zalando.no', 'ebay.com', 'aliexpress.com'], apps: [] },
    { key: 'Meldinger', icon: 'chat', emoji: '💬', sites: ['messenger.com', 'web.whatsapp.com', 'discord.com', 'web.telegram.org'], apps: ['Discord', 'WhatsApp', 'Telegram', 'Messenger'] },
  ];
  const APP_SUGGESTIONS = ['Discord', 'steam', 'EpicGamesLauncher', 'Battle.net', 'RiotClientServices', 'WhatsApp', 'Telegram', 'Spotify'];
  const QUOTES = [
    'Én økt om gangen.',
    'Fristelsen varer i to minutter. Stoltheten varer hele dagen.',
    'Du trenger ikke være motivert – du trenger bare å begynne.',
    'Telefonen kan vente.',
    'Fokus er en muskel. Akkurat nå trener du den.',
    'Små økter blir store resultater.',
    'Kjedsomhet er hjernen som lader opp.',
    'Knoppen vokser mens du jobber.',
  ];

  // ================================================================== Vert (Windows-appen) og API
  // Vertsappen: WebView2 på Windows, WKWebView på Mac
  const winHost = window.chrome?.webview;
  const macHost = window.webkit?.messageHandlers?.fokus;
  const isApp = new URLSearchParams(location.search).has('app') && !!(winHost || macHost);
  const isMac = isApp && !!macHost;
  if (isApp) document.body.classList.add('app');
  if (isMac) document.body.classList.add('mac');
  const host = (msg) => { if (!isApp) return; if (winHost) winHost.postMessage(msg); else macHost.postMessage(msg); };

  let token = '';
  try {
    token = localStorage.getItem('fokus.token') || '';
    const m = location.hash.match(/t=([a-f0-9]+)/);
    if (m) { token = m[1]; localStorage.setItem('fokus.token', token); }
  } catch { }
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);

  async function api(path, body) {
    const opt = { headers: { 'X-Fokus-Token': token } };
    if (body !== undefined) {
      opt.method = 'POST';
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(body);
    }
    const res = await fetch('/api/' + path, opt);
    let data = null;
    try { data = await res.json(); } catch { }
    if (!res.ok) { const e = new Error(data?.error || `Feil ${res.status}`); e.status = res.status; throw e; }
    return data;
  }

  // ================================================================== Tilstand
  let S = null;
  let connError = null;
  let view = localStorage.getItem('fokus.view') || 'hjem';
  const ui = { minutes: null, listIds: null, strict: null, name: '' };
  const host$ = { autostart: null, version: '', update: null, updateState: '', maximized: false };
  const prefs = { animate: localStorage.getItem('fokus.animate') !== '0' };
  let lastKey = '';
  let modal = null;
  let drawer = null;
  let meadow = null, meadowKey = '';
  const bud = { progress: 0 };

  async function refresh() {
    try { applyState(await api('state')); }
    catch (e) { connError = e; renderConnError(); }
  }

  function applyState(s) {
    const prev = S;
    S = s;
    connError = null;
    detectEvents(prev, s);
    syncMeadow();
    render();
  }

  async function act(path, body, okMsg) {
    try {
      const s = await api(path, body ?? {});
      if (okMsg) toast(okMsg);
      applyState(s);
      return true;
    } catch (e) {
      toast(e.message, 'error');
      return false;
    }
  }

  // ================================================================== Engen i bakgrunnen
  function syncMeadow() {
    if (!window.Meadow) return;
    if (!meadow) {
      meadow = Meadow.mount($('#bg'), {
        fps: () => (!prefs.animate ? 1 : view === 'eng' ? 40 : 24),
        budX: 0.9,
        onFlowerClick: (f) => { if (view === 'eng') openHerbarium(f.species); },
      });
    }
    const g = S.garden;
    const key = `${g.flowers.length}|${g.flowers.at(-1)?.id || ''}|${S.session ? 1 : 0}`;
    if (key === meadowKey) return;
    meadowKey = key;
    meadow.update({
      flowers: g.flowers,
      species: Object.fromEntries(g.species.map((s) => [s.id, s])),
      bud: S.session ? bud : null,
    });
  }

  // ================================================================== Rendering
  const NAV = [
    { id: 'hjem', label: 'Fokus', icon: 'focus' },
    { id: 'eng', label: 'Engen', icon: 'meadow' },
    { id: 'lister', label: 'Blokkering', icon: 'shield' },
    { id: 'plan', label: 'Timeplan', icon: 'calendar' },
    { id: 'fremgang', label: 'Statistikk', icon: 'chart' },
  ];

  function render(force = false) {
    if (!S) return;
    renderChrome();
    const key = view + JSON.stringify(ui) + JSON.stringify(host$) + JSON.stringify({ ...S, now: 0 });
    if (!force && key === lastKey) return;
    const active = document.activeElement;
    if (!force && active && $('#view').contains(active) && active.matches('input')) return;
    lastKey = key;
    $('#view').innerHTML = (VIEWS[view] || VIEWS.hjem)();
    afterRender();
    tick();
  }

  function afterRender() {
    const r = $('#f-range');
    if (r) r.style.setProperty('--p', `${((r.value - r.min) / (r.max - r.min)) * 100}%`);
  }

  function renderChrome() {
    document.body.className = document.body.className.replace(/\bview-\S+/g, '').trim() + ` view-${view}`;
    const g = S.garden;
    const newSpecies = g.species.filter((s) => !s.discovered && s.price <= S.progress.coins && s.level <= S.level.level).length;
    $('#nav-items').innerHTML = NAV.map((n) => `
      <button class="nav-item ${view === n.id ? 'active' : ''}" data-view="${n.id}" title="${n.label}">${icon(n.icon)}<span>${n.label}</span>
        ${n.id === 'eng' && newSpecies ? `<span class="badge" title="Du har råd til nye arter">${newSpecies} ny${newSpecies > 1 ? 'e' : ''}</span>` : ''}
        ${n.id === 'hjem' && S.session ? `<span class="badge num" id="nav-timer"></span>` : ''}
      </button>`).join('');
    const L = S.level, p = S.progress;
    $('#nav-foot').innerHTML = `
      <div class="nav-profile">
        <div class="row"><span class="lvl">Nivå ${L.level}</span><span class="ttl">${esc(L.title)}</span></div>
        <div class="bar" style="margin-top:8px"><div style="width:${(100 * L.xpInLevel / L.xpForLevel).toFixed(1)}%"></div></div>
        <div class="stats">
          <span title="Streak">${icon('flame', 'ico-fire')}${p.streak}</span>
          <span title="Mynter">${icon('coin', 'ico-gold')}${p.coins}</span>
          <span title="Blomster på engen">${icon('meadow', 'ico-green')}${g.total}</span>
        </div>
      </div>
      <button class="nav-item ${view === 'innstillinger' ? 'active' : ''}" data-view="innstillinger">${icon('settings')}<span>Innstillinger</span></button>`;
    const st = $('#tb-status');
    if (st) st.innerHTML = S.session ? `· <b>${esc(S.session.name)}</b> <span id="tb-timer"></span>` : '';
    const up = $('#tb-update');
    if (up) {
      up.hidden = !host$.update;
      up.textContent = host$.updateState || (host$.update ? `Oppdater til ${host$.update}` : '');
    }
  }

  function renderConnError() {
    const unauthorized = connError?.status === 401;
    $('#view').innerHTML = `
      <div class="card conn-error">
        ${icon(unauthorized ? 'lock' : 'power')}
        <h2 style="font-size:20px;margin-bottom:6px">${unauthorized ? 'Nøkkelen er utdatert' : 'Får ikke kontakt med vakten'}</h2>
        <p class="muted">${unauthorized ? 'Lukk vinduet og åpne Fokus på nytt fra startmenyen.' : 'Bakgrunnsvakten svarer ikke. Åpne Fokus på nytt fra startmenyen, så prøver den å starte vakten.'}</p>
        <button class="btn" data-action="retry">Prøv igjen</button>
      </div>`;
    lastKey = '';
  }

  const head = (title, sub, right = '') => `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</div>`;

  // ================================================================== Fokus (hjem)
  function viewHome() {
    if (S.session) return sessionView();
    const lists = S.lists;
    if (ui.minutes == null) ui.minutes = S.settings.defaultMinutes;
    if (ui.strict == null) ui.strict = S.settings.strictByDefault;
    if (ui.listIds == null) ui.listIds = lists.map((l) => l.id);
    ui.listIds = ui.listIds.filter((id) => lists.some((l) => l.id === id));
    const end = new Date(Date.now() + ui.minutes * 60000);
    const hour = new Date().getHours();
    const greet = hour < 5 ? 'God natt' : hour < 10 ? 'God morgen' : hour < 17 ? 'Hei' : 'God kveld';
    const presets = [25, 50, 90, 120];

    return `<div class="focus-wrap">
      <div class="card focus-card">
        <div class="greet">${greet}. Hva skal du jobbe med?</div>
        <div class="sub">Distraksjonene blokkeres, og en ny blomst begynner å vokse i engen.</div>
        <input class="task-input" id="f-name" maxlength="60" placeholder="F.eks. Matte 2A, øving 7" value="${esc(ui.name)}">

        <div class="field-label"><span>Varighet</span></div>
        <div class="dur-row">
          <div>
            <input type="range" id="f-range" min="5" max="180" step="5" value="${Math.min(180, Math.max(5, ui.minutes))}">
            <div class="presets">${presets.map((m) => `<button data-action="dur" data-min="${m}" class="${ui.minutes === m ? 'on' : ''}">${fmtMin(m)}</button>`).join('')}</div>
          </div>
          <div class="dur-big" id="f-dur">${ui.minutes}<span>min</span></div>
        </div>

        <div class="field-label"><span>Blokker</span>${lists.length ? '' : '<a href="#" data-action="goto" data-view="lister" class="small" style="color:var(--accent)">Lag en blokkliste</a>'}</div>
        <div class="chips">
          ${lists.map((l) => `<button class="toggle-chip ${ui.listIds.includes(l.id) ? 'on' : ''}" data-action="pick-list" data-id="${esc(l.id)}"><span class="dot"></span>${esc(l.name)}</button>`).join('')}
        </div>

        <div class="plan-facts">
          <div class="fact"><div class="k">${icon('clock')}Ferdig</div><div class="v" id="f-end">${fmtTime(end)}</div></div>
          <div class="fact"><div class="k">${icon('star')}Belønning</div><div class="v" id="f-xp">+${xpPreview(ui.minutes, ui.strict)} XP</div></div>
          <div class="fact"><div class="k">${icon('meadow')}Blomster</div><div class="v" id="f-fl">${flowersPreview(ui.minutes)}</div></div>
        </div>

        <label class="hard-row">
          ${icon('lock')}
          <span class="t"><b>Streng modus</b><span>Kan ikke avbrytes før tiden er ute. +20 % XP og større sjanse for sjeldne blomster.</span></span>
          <span class="switch violet"><input type="checkbox" id="f-strict" ${ui.strict ? 'checked' : ''}><span class="knob"></span></span>
        </label>

        <div class="start-wrap">
          <button class="btn accent big" data-action="start" ${ui.listIds.length ? '' : 'disabled'}>${icon('play', 'fill')}Start fokus</button>
        </div>
      </div>
      <div class="side-stack">${goalCard()}${upcomingCard()}${eventsCard()}</div>
    </div>`;
  }

  function sessionView() {
    const s = S.session;
    const plannedMin = Math.round((new Date(s.plannedEnd) - new Date(s.start)) / 60000);
    const focusMin = plannedMin - (s.pausedMinutes || 0);
    const R = 120, C = 2 * Math.PI * R;
    const attemptList = Object.entries(s.attemptsByApp || {}).map(([a, n]) => `${esc(a)} ×${n}`).join(', ');
    return `<div class="session-wrap">
      <div class="card session-card ${s.strict ? 'strict' : ''}">
        <div class="session-tags">
          ${s.kind === 'Scheduled' ? `<span class="tag">${icon('calendar')}Planlagt</span>` : `<span class="tag live">${icon('focus')}Fokusøkt</span>`}
          ${s.strict ? `<span class="tag strict">${icon('lock')}Streng</span>` : ''}
        </div>
        <div class="session-name">${esc(s.name)}</div>
        <div class="ring-wrap">
          <svg viewBox="0 0 260 260">
            <circle class="ring-bg" cx="130" cy="130" r="${R}" fill="none" stroke-width="6"/>
            <circle class="ring-fg" id="ring" cx="130" cy="130" r="${R}" fill="none" stroke-width="6" stroke-linecap="round"
              stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}" data-c="${C}"/>
          </svg>
          <div class="ring-center">
            <div class="ring-time" id="ring-time">--:--</div>
            <div class="ring-sub">ferdig ${fmtTime(s.plannedEnd)}</div>
          </div>
        </div>
        <div class="session-stats">
          <div><b id="elapsed">0 min</b><span>fokusert</span></div>
          <div><b>+${xpPreview(focusMin, s.strict, s.blockAttempts)} XP</b><span>${plural(flowersPreview(focusMin, s.blockAttempts), 'blomst', 'blomster')}</span></div>
          <div title="${attemptList}"><b style="${s.blockAttempts ? 'color:var(--red)' : ''}">${s.blockAttempts}</b><span>blokkerte forsøk</span></div>
        </div>
        <div class="session-actions">
          <button class="btn" data-action="extend" data-min="5">${icon('plus')}5 min</button>
          <button class="btn" data-action="extend" data-min="15">${icon('plus')}15 min</button>
          ${s.strict ? `<button class="btn" disabled>${icon('lock')}Låst</button>` : `<button class="btn subtle danger" data-action="stop">Avbryt</button>`}
        </div>
        <div class="quote" id="quote"></div>
        ${s.pausedMinutes ? `<div class="small faint" style="margin-top:8px">${s.pausedMinutes} min trukket fra (PC-en var av eller i dvale)</div>` : ''}
      </div>
      <div class="card blocking">
        <h3>${icon('shield')}Blokkert nå<span class="right">${S.block.apps.length} apper · ${S.block.sites.length} nettsider</span></h3>
        <div class="chips">
          ${S.block.apps.map((a) => `<span class="pill">${icon('app')}${esc(a)}</span>`).join('')}
          ${S.block.sites.slice(0, 18).map((a) => `<span class="pill">${icon('globe')}${esc(a)}</span>`).join('')}
          ${S.block.sites.length > 18 ? `<span class="pill">+${S.block.sites.length - 18}</span>` : ''}
        </div>
      </div>
    </div>`;
  }

  function goalCard() {
    const p = S.progress;
    const pct = Math.min(1, p.todayMinutes / p.dailyGoal);
    const R = 27, C = 2 * Math.PI * R;
    let note;
    if (p.streakSafeToday) note = `Dagsmålet er nådd. Streaken er ${plural(p.streak, 'dag', 'dager')}.`;
    else if (p.streak > 0) note = `${fmtMin(p.dailyGoal - p.todayMinutes)} igjen for å holde streaken på ${plural(p.streak, 'dag', 'dager')}.`;
    else note = 'Nå dagsmålet for å starte en ny streak.';
    return `<div class="card">
      <h3>Dagens mål</h3>
      <div class="goal">
        <svg class="ring" viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="${R}" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="5"/>
          <circle cx="32" cy="32" r="${R}" fill="none" stroke="${pct >= 1 ? 'var(--accent)' : 'var(--fire)'}" stroke-width="5"
            stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}"/>
        </svg>
        <div><div class="big">${fmtMin(p.todayMinutes)}</div><div class="faint small">av ${fmtMin(p.dailyGoal)}</div></div>
      </div>
      <div class="streak-note">${icon('flame')}<span>${note}</span></div>
    </div>`;
  }

  function upcomingCard() {
    const items = [];
    for (const s of S.schedules) {
      if (s.activeNow) items.push({ s, at: new Date(S.now), end: s.activeUntil, live: true });
      else if (s.next && s.enabled) items.push({ s, at: new Date(s.next.start), end: s.next.end, skipped: s.next.skipped });
    }
    items.sort((a, b) => a.at - b.at);
    return `<div class="card">
      <h3>Planlagt<span class="right"><a href="#" data-action="goto" data-view="plan" style="color:var(--text-3)">Timeplan</a></span></h3>
      ${items.slice(0, 3).map((i) => `<div class="up-item">
          <div class="up-when">${i.live ? '<span class="tag live">Nå</span>' : fmtDayTime(i.at)}</div>
          <div class="spacer"><b>${esc(i.s.name)}</b><span class="small faint">til ${fmtTime(i.end)}${i.skipped ? ' · hoppes over' : ''}</span></div>
          ${i.s.strict ? icon('lock', 'faint') : ''}
        </div>`).join('') || '<div class="small faint">Ingen planlagte økter ennå.</div>'}
    </div>`;
  }

  function eventsCard() {
    const ev = S.events.slice(0, 10);
    if (!ev.length) return '';
    return `<div class="card"><h3>Siste hendelser</h3><div class="events">
      ${ev.map((e) => `<div class="event ${esc(e.type)}"><time>${fmtTime(e.at)}</time><span>${esc(e.text)}</span></div>`).join('')}
    </div></div>`;
  }

  // ================================================================== Engen
  function viewMeadow() {
    const g = S.garden;
    const found = g.species.filter((s) => s.discovered).length;
    return `<div class="eng-view">
      <div class="eng-bar">
        <div><h2>Engen din</h2><div class="small faint">${S.session ? 'En knopp vokser mens du jobber' : 'Vokser med hver fullførte økt'}</div></div>
        <div class="st"><b>${g.total}</b><span>blomster</span></div>
        <div class="st"><b>${found}/${g.species.length}</b><span>arter</span></div>
        <div class="st"><b style="color:var(--gold)">${S.progress.coins}</b><span>mynter</span></div>
        <button class="btn accent" data-action="herbarium">${icon('book')}Herbarium</button>
      </div>
      ${g.total === 0 ? '<div class="eng-hint">Fullfør en fokusøkt for å plante dine første blomster</div>' : '<div class="eng-hint">Hold musa over en blomst for å se når den ble plantet</div>'}
    </div>`;
  }

  function openHerbarium(focusId) {
    drawer = { kind: 'herb', focus: focusId };
    drawDrawer();
  }

  function herbariumHtml() {
    const g = S.garden, coins = S.progress.coins, lvl = S.level.level;
    const order = { Vanlig: 0, Uvanlig: 1, Sjelden: 2, Episk: 3, Legendarisk: 4 };
    const list = [...g.species].sort((a, b) => (b.discovered - a.discovered) || order[a.rarity] - order[b.rarity] || a.price - b.price);
    return `<div class="drawer-head">
        <div><h2>Herbarium</h2><div class="small faint">${g.species.filter((s) => s.discovered).length} av ${g.species.length} arter oppdaget. Oppdagede arter kan vokse frem etter økter.</div></div>
        <span class="spacer"></span>
        <span class="coins-pill">${icon('coin')}${coins}</span>
        <button class="btn subtle" data-action="close-drawer" title="Lukk">${icon('x')}</button>
      </div>
      <div class="drawer-body"><div class="herb-grid">
        ${list.map((s) => {
          const can = coins >= s.price && lvl >= s.level;
          const why = lvl < s.level ? `Nivå ${s.level}` : coins < s.price ? `${s.price - coins} mynter til` : '';
          return `<div class="herb ${s.discovered ? '' : 'locked'}" id="herb-${s.id}">
            <canvas width="312" height="416" data-specimen="${s.id}" data-locked="${s.discovered ? 0 : 1}"></canvas>
            <span class="rar ${s.rarity}">${s.rarity}</span>
            ${s.discovered ? `<span class="count">×${s.count}</span>` : ''}
            <div class="meta">
              <div class="nm">${s.discovered ? esc(s.name) : esc(s.name)}</div>
              <div class="lt">${esc(s.latin)}</div>
              ${s.discovered ? `<div class="note">${esc(s.note)}</div>`
                : `<button class="buy" data-action="discover" data-id="${s.id}" ${can ? '' : 'disabled'}>${can ? `${icon('coin')}Oppdag for ${s.price}` : `${icon('lock')}${why}`}</button>`}
            </div>
          </div>`;
        }).join('')}
      </div></div>`;
  }

  function drawDrawer() {
    const root = $('#drawer-root');
    if (!drawer) { root.innerHTML = ''; return; }
    const scroll = $('.drawer-body')?.scrollTop || 0;
    root.innerHTML = `<div class="drawer-backdrop" data-action="close-drawer"></div><div class="drawer">${herbariumHtml()}</div>`;
    root.querySelectorAll('canvas[data-specimen]').forEach((c) => Meadow.drawSpecimen(c, c.dataset.specimen, { locked: c.dataset.locked === '1' }));
    const body = $('.drawer-body');
    if (body) body.scrollTop = scroll;
    if (drawer.focus) {
      const el = document.getElementById('herb-' + drawer.focus);
      if (el) { el.scrollIntoView({ block: 'center' }); el.style.outline = '2px solid var(--accent)'; }
      drawer.focus = null;
    }
  }

  // ================================================================== Blokkering
  function viewLists() {
    return `${head('Blokkering', 'Grupper av apper og nettsider som blokkeres under øktene dine.')}
      ${S.extensionConnected ? '' : `<div class="setting click" data-action="goto" data-view="innstillinger" style="margin-bottom:18px">
        <span class="s-ico">${icon('globe')}</span>
        <div class="s-text"><div class="s-title">Få en egen blokkeringsside i nettleseren</div><div class="s-desc">Installer Fokus-utvidelsen for Chrome eller Edge – tar ett minutt.</div></div>
        ${icon('chevron', 'faint')}</div>`}
      <div class="section-title" style="margin-top:0">Ferdige lister</div>
      <div class="preset-grid">
        ${PRESETS.map((p, i) => `<button class="preset" data-action="preset-list" data-i="${i}">${icon(p.icon)}${esc(p.key)}${icon('plus')}</button>`).join('')}
      </div>
      <div class="section-title">Dine lister</div>
      ${S.lists.map((l) => `<div class="card list-card">
        <div class="head">
          <div class="ic">${esc(l.icon)}</div>
          <div class="spacer"><div class="nm">${esc(l.name)}</div><div class="small faint">${plural(l.apps.length, 'app', 'apper')} · ${plural(l.sites.length, 'nettside', 'nettsider')}</div></div>
          <button class="btn" data-action="edit-list" data-id="${esc(l.id)}">${icon('edit')}Rediger</button>
        </div>
        ${l.apps.length || l.sites.length ? `<div class="list-items">
          ${l.apps.map((a) => `<span class="pill">${icon('app')}${esc(a)}</span>`).join('')}
          ${l.sites.slice(0, 12).map((a) => `<span class="pill">${icon('globe')}${esc(a)}</span>`).join('')}
          ${l.sites.length > 12 ? `<span class="pill">+${l.sites.length - 12}</span>` : ''}
        </div>` : ''}
      </div>`).join('') || '<div class="empty">Ingen lister ennå. Start med en ferdig liste over.</div>'}
      <button class="btn" data-action="new-list" style="margin-top:8px">${icon('plus')}Ny liste</button>
      <div class="setting" style="margin-top:26px">
        <span class="s-ico">${icon('info')}</span>
        <div class="s-text"><div class="s-title">Slik fungerer blokkeringen</div>
          <div class="s-desc">Apper lukkes med en gang de åpnes, og hvert forsøk telles. Nettsider blokkeres i alle nettlesere – er en side allerede åpen, last den inn på nytt.</div></div>
      </div>`;
  }

  function openListEditor(list) {
    const ed = list ? { ...list, apps: [...list.apps], sites: [...list.sites] } : { id: '', name: '', icon: '🎯', apps: [], sites: [] };
    ed.siteDraft = ''; ed.appDraft = ''; ed.procs = null; ed.procFilter = '';
    modal = {
      kind: 'list', ed,
      render: () => `<div class="modal-body">
        <h2>${list ? 'Rediger liste' : 'Ny liste'}</h2>
        <div class="field-label">Navn</div>
        <input id="m-name" maxlength="60" value="${esc(ed.name)}" placeholder="F.eks. Sosiale medier">
        <div class="field-label">Ikon</div>
        <div class="icon-pick">${LIST_ICONS.map((i) => `<button class="${ed.icon === i ? 'on' : ''}" data-action="m-icon" data-icon="${i}">${i}</button>`).join('')}</div>

        <div class="field-label"><span>Nettsider</span><span class="faint">${ed.sites.length}</span></div>
        <div class="add-row"><input id="m-site" placeholder="f.eks. youtube.com" value="${esc(ed.siteDraft)}"><button class="btn" data-action="m-add-site">Legg til</button></div>
        <div class="chips" style="margin-top:8px">${ed.sites.map((s, i) => `<span class="pill">${esc(s)}<button class="x" data-action="m-rm-site" data-i="${i}" title="Fjern">${icon('x')}</button></span>`).join('')}</div>

        <div class="field-label"><span>Apper</span><span class="faint">${ed.apps.length}</span></div>
        <div class="add-row"><input id="m-app" placeholder="Prosessnavn, f.eks. Discord" value="${esc(ed.appDraft)}"><button class="btn" data-action="m-add-app">Legg til</button></div>
        <div class="suggest">
          <button data-action="m-procs">${ed.procs ? 'Oppdater listen' : 'Velg blant programmer som kjører'}</button>
          ${APP_SUGGESTIONS.filter((a) => !ed.apps.some((x) => x.toLowerCase() === a.toLowerCase())).map((a) => `<button data-action="m-sugg-app" data-app="${esc(a)}">+ ${esc(a)}</button>`).join('')}
        </div>
        ${ed.procs ? `<input id="m-procfilter" placeholder="Søk …" value="${esc(ed.procFilter)}" style="margin-top:8px">
          <div class="proc-list">${ed.procs.filter((p) => !ed.procFilter || (p.name + p.description).toLowerCase().includes(ed.procFilter.toLowerCase()))
            .map((p) => `<div class="proc" data-action="m-pick-proc" data-app="${esc(p.name)}"><span>${esc(p.description)}</span><small>${esc(p.name)}</small></div>`).join('') || '<div class="empty">Ingen treff</div>'}</div>` : ''}
        <div class="chips" style="margin-top:8px">${ed.apps.map((a, i) => `<span class="pill">${esc(a)}<button class="x" data-action="m-rm-app" data-i="${i}" title="Fjern">${icon('x')}</button></span>`).join('')}</div>
      </div>
      <div class="modal-foot">
        ${list ? `<button class="btn subtle danger" data-action="m-delete-list">${icon('trash')}Slett</button>` : ''}
        <span class="spacer"></span>
        <button class="btn accent" data-action="m-save-list">Lagre</button>
        <button class="btn" data-action="close-modal">Avbryt</button>
      </div>`,
    };
    drawModal();
    $('#m-name')?.focus();
  }

  function addSites(ed, text) {
    for (const raw of String(text).split(/[\s,;]+/)) {
      const d = raw.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/:?#].*$/, '').replace(/^www\./, '');
      if (d && d.includes('.') && !ed.sites.includes(d)) ed.sites.push(d);
    }
  }
  function addApp(ed, name) {
    const a = String(name).trim().replace(/^"|"$/g, '').split(/[\\/]/).pop().replace(/\.exe$/i, '');
    if (a && !ed.apps.some((x) => x.toLowerCase() === a.toLowerCase())) ed.apps.push(a);
  }

  // ================================================================== Timeplan
  function viewPlan() {
    const scheds = S.schedules;
    return `${head('Timeplan', 'Faste økter som starter og slutter av seg selv – og gir XP og blomster som vanlige økter.',
      `<button class="btn accent" data-action="new-sched">${icon('plus')}Ny planlagt økt</button>`)}
      <div class="card">${weekGrid(scheds)}</div>
      <div class="section-title">Planlagte økter</div>
      ${scheds.length ? scheds.map(schedItem).join('') : '<div class="setting"><span class="s-ico">' + icon('info') + '</span><div class="s-text"><div class="s-title">Ingen planlagte økter</div><div class="s-desc">Eksempel: hverdager 08:15–16:00 med sosiale medier blokkert.</div></div></div>'}`;
  }

  function weekGrid(scheds) {
    const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    let from = 7 * 60, to = 23 * 60;
    for (const s of scheds) {
      const a = mins(s.start), b = mins(s.end);
      if (a > b) { from = 0; to = 24 * 60; }
      from = Math.min(from, Math.floor(a / 60) * 60);
      to = Math.max(to, Math.ceil(b / 60) * 60);
    }
    const PX = 0.55, H = (to - from) * PX, y = (m) => (m - from) * PX;
    const segs = Array.from({ length: 7 }, () => []);
    for (const s of scheds) {
      const a = mins(s.start), b = mins(s.end);
      for (const day of s.days) {
        const di = DAY_KEYS.indexOf(day);
        if (a < b) segs[di].push({ s, a, b });
        else { segs[di].push({ s, a, b: 24 * 60 }); segs[(di + 1) % 7].push({ s, a: 0, b, cont: true }); }
      }
    }
    const now = new Date(), todayIdx = (now.getDay() + 6) % 7, nowM = now.getHours() * 60 + now.getMinutes();
    const hours = [];
    for (let m = from; m <= to; m += 120) hours.push(m);
    return `<div class="week">
      <div></div>${DAY_LBL.map((d, i) => `<div class="week-head ${i === todayIdx ? 'today' : ''}">${d}</div>`).join('')}
      <div class="week-hours" style="height:${H}px">${hours.map((m) => `<div style="top:${y(m)}px">${pad(Math.floor(m / 60) % 24)}</div>`).join('')}</div>
      ${segs.map((list, i) => `<div class="week-col ${i === todayIdx ? 'today' : ''}" style="height:${H}px">
        ${hours.map((m) => `<div class="week-line" style="top:${y(m)}px"></div>`).join('')}
        ${list.filter((g) => g.b > from && g.a < to).map((g) => {
          const top = y(Math.max(g.a, from)), h = Math.max(16, y(Math.min(g.b, to)) - top);
          return `<div class="week-block ${g.s.strict ? 'strict' : ''} ${g.s.enabled ? '' : 'disabled'}" style="top:${top}px;height:${h}px"
            data-action="edit-sched" data-id="${esc(g.s.id)}" title="${esc(g.s.name)} ${esc(g.s.start)}–${esc(g.s.end)}">
            ${g.cont ? '' : `<b>${esc(g.s.name)}</b><br><span style="opacity:.7">${esc(g.s.start)}–${esc(g.s.end)}</span>`}</div>`;
        }).join('')}
        ${i === todayIdx && nowM >= from && nowM <= to ? `<div class="week-now" style="top:${y(nowM)}px"></div>` : ''}
      </div>`).join('')}
    </div>`;
  }

  function schedItem(s) {
    const lists = s.listIds.map((id) => S.lists.find((l) => l.id === id)).filter(Boolean);
    let status;
    if (!s.enabled) status = '<span class="tag">Av</span>';
    else if (s.activeNow) status = `<span class="tag live">Pågår til ${fmtTime(s.activeUntil)}</span>`;
    else if (s.skippedNow) status = '<span class="tag skip">Hoppet over i dag</span>';
    else if (s.next) status = s.next.skipped ? `<span class="tag skip">Hopper over ${fmtDayTime(s.next.start)}</span>` : `<span class="tag">Neste: ${fmtDayTime(s.next.start)}</span>`;
    const locked = s.activeNow && s.strict;
    const skipped = (s.next && s.next.skipped) || s.skippedNow;
    return `<div class="setting">
      <div class="sched-time">${esc(s.start)}–${esc(s.end)}</div>
      <div class="s-text">
        <div class="row wrap" style="gap:8px"><span class="s-title">${esc(s.name)}</span>${s.strict ? `<span class="tag strict">${icon('lock')}Streng</span>` : ''}${status || ''}</div>
        <div class="row wrap small faint" style="margin-top:6px;gap:12px">
          <div class="days">${DAY_KEYS.map((d, i) => `<span class="day ${s.days.includes(d) ? 'on' : ''}">${DAY_LBL[i][0]}</span>`).join('')}</div>
          <span>${lists.map((l) => esc(l.name)).join(' · ') || 'Ingen lister'}</span>
        </div>
      </div>
      ${skipped ? `<button class="btn sm" data-action="unskip" data-id="${esc(s.id)}">Angre</button>`
        : s.enabled && !locked ? `<button class="btn sm subtle" data-action="skip" data-id="${esc(s.id)}">${s.activeNow ? 'Hopp over i dag' : 'Hopp over neste'}</button>` : ''}
      <button class="btn sm" data-action="edit-sched" data-id="${esc(s.id)}">Rediger</button>
      <span class="switch" title="Slå av/på"><input type="checkbox" data-action="toggle-sched" data-id="${esc(s.id)}" ${s.enabled ? 'checked' : ''} ${locked ? 'disabled' : ''}><span class="knob"></span></span>
    </div>`;
  }

  function openSchedEditor(sched) {
    const ed = sched
      ? { ...sched, days: [...sched.days], listIds: [...sched.listIds] }
      : { id: '', name: '', enabled: true, days: DAY_KEYS.slice(0, 5), start: '08:15', end: '16:00', listIds: S.lists.slice(0, 1).map((l) => l.id), strict: false };
    const locked = sched && sched.activeNow && sched.strict;
    modal = {
      kind: 'sched', ed,
      render: () => `<div class="modal-body">
        <h2>${sched ? 'Rediger planlagt økt' : 'Ny planlagt økt'}</h2>
        ${locked ? '<div class="small" style="color:var(--violet);margin-top:6px">Denne strenge økta pågår nå. Du kan endre den når den er ferdig.</div>' : ''}
        <div class="field-label">Navn</div>
        <input id="m-sname" maxlength="60" value="${esc(ed.name)}" placeholder="F.eks. Skoledag, kveldslesing">
        <div class="field-label"><span>Dager</span><span><button class="btn sm subtle" data-action="m-days" data-set="weekdays">Hverdager</button><button class="btn sm subtle" data-action="m-days" data-set="all">Alle</button></span></div>
        <div class="row wrap" style="gap:4px">${DAY_KEYS.map((d, i) => `<button class="day ${ed.days.includes(d) ? 'on' : ''}" data-action="m-day" data-day="${d}">${DAY_LBL[i]}</button>`).join('')}</div>
        <div class="row" style="gap:12px">
          <div class="spacer"><div class="field-label">Fra</div><input type="time" id="m-start" value="${esc(ed.start)}"></div>
          <div class="spacer"><div class="field-label">Til</div><input type="time" id="m-end" value="${esc(ed.end)}"></div>
        </div>
        <div class="small faint" style="margin-top:6px">Til før fra betyr over midnatt, f.eks. 23:00–06:00.</div>
        <div class="field-label">Blokker</div>
        <div class="chips">${S.lists.map((l) => `<button class="toggle-chip ${ed.listIds.includes(l.id) ? 'on' : ''}" data-action="m-slist" data-id="${esc(l.id)}"><span class="dot"></span>${esc(l.name)}</button>`).join('')}</div>
        <label class="hard-row">${icon('lock')}<span class="t"><b>Streng</b><span>Kan ikke avbrytes, hoppes over eller endres mens den pågår.</span></span>
          <span class="switch violet"><input type="checkbox" id="m-sstrict" ${ed.strict ? 'checked' : ''}><span class="knob"></span></span></label>
        <label class="hard-row" style="margin-top:6px">${icon('power')}<span class="t"><b>Aktiv</b><span>Slå av for å pause tidsplanen uten å slette den.</span></span>
          <span class="switch"><input type="checkbox" id="m-senabled" ${ed.enabled ? 'checked' : ''}><span class="knob"></span></span></label>
      </div>
      <div class="modal-foot">
        ${sched && !locked ? `<button class="btn subtle danger" data-action="m-delete-sched">${icon('trash')}Slett</button>` : ''}
        <span class="spacer"></span>
        <button class="btn accent" data-action="m-save-sched" ${locked ? 'disabled' : ''}>Lagre</button>
        <button class="btn" data-action="close-modal">Avbryt</button>
      </div>`,
    };
    drawModal();
  }

  // ================================================================== Statistikk
  function viewProgress() {
    const L = S.level, p = S.progress;
    const unlocked = S.achievements.filter((a) => a.unlockedAt).length;
    const R = 33, C = 2 * Math.PI * R, frac = L.xpInLevel / L.xpForLevel;
    return `${head('Statistikk', 'Fremgangen din, dag for dag.')}
      <div class="grid stat-top">
        <div class="card level-card">
          <div class="level-badge">
            <svg viewBox="0 0 72 72"><circle cx="36" cy="36" r="${R}" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="4"/>
            <circle cx="36" cy="36" r="${R}" fill="none" stroke="var(--accent)" stroke-width="4" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}"/></svg>
            ${L.level}
          </div>
          <div class="spacer">
            <div style="font-family:var(--font-display);font-size:20px;font-weight:600">${esc(L.title)}</div>
            <div class="small faint" style="margin-top:2px">${L.xpForLevel - L.xpInLevel} XP til nivå ${L.level + 1}${L.nextTitle ? ` · «${esc(L.nextTitle)}» på nivå ${L.nextTitleLevel}` : ''}</div>
          </div>
        </div>
        <div class="card"><div class="k-label">${icon('flame', 'ico-fire')}Streak</div><div class="big-num">${plural(p.streak, 'dag', 'dager')}</div><div class="small faint">Rekord: ${plural(p.longestStreak, 'dag', 'dager')}</div></div>
        <div class="card"><div class="k-label">${icon('clock')}Fokustid</div><div class="big-num">${fmtHours(p.totalMinutes)} t</div><div class="small faint">${plural(p.totalSessions, 'økt', 'økter')}</div></div>
        <div class="card"><div class="k-label">${icon('meadow', 'ico-green')}Engen</div><div class="big-num">${S.garden.total}</div><div class="small faint">${S.garden.species.filter((s) => s.discovered).length} arter oppdaget</div></div>
      </div>
      <div class="grid" style="grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);margin-top:12px">
        <div class="card">
          <h3>Siste 20 uker<span class="right legend">Mindre <span class="hm"></span><span class="hm l1"></span><span class="hm l2"></span><span class="hm l3"></span><span class="hm l4"></span> Mer</span></h3>
          ${heatmap()}
        </div>
        <div class="card"><h3>Denne uka<span class="right">${fmtMin(p.weekMinutes)}</span></h3>${weekBars()}</div>
      </div>
      <div class="section-title">Prestasjoner <span class="faint" style="font-weight:400">· ${unlocked} av ${S.achievements.length}</span></div>
      <div class="ach-grid">${S.achievements.map((a) => `
        <div class="ach ${a.unlockedAt ? '' : 'locked'}" title="${a.unlockedAt ? 'Låst opp ' + fmtDate(a.unlockedAt) : 'Ikke låst opp ennå'}">
          <div class="ai">${icon(a.unlockedAt ? (ACH_ICON[a.id] || 'star') : 'lock')}</div>
          <div><b>${esc(a.name)}</b><span>${esc(a.description)}</span></div>
        </div>`).join('')}</div>
      <div class="section-title">Historikk</div>
      <div class="card" style="padding:6px 14px">
        ${S.history.length ? `<table class="history">
          <thead><tr><th>Dato</th><th>Økt</th><th>Tid</th><th>XP</th><th>Blomster</th><th>Forsøk</th><th></th></tr></thead>
          <tbody>${S.history.map((h) => `<tr>
            <td class="num">${fmtDate(h.start)} ${fmtTime(h.start)}</td>
            <td>${esc(h.name)} ${h.strict ? icon('lock', 'faint') : ''}</td>
            <td class="num">${fmtMin(h.focusMinutes)}</td>
            <td class="num">${h.xp ? '+' + h.xp : '–'}</td>
            <td class="num">${h.flowersPlanted || '–'}</td>
            <td class="num">${h.blockAttempts}</td>
            <td>${h.completed ? '<span class="ok">Fullført</span>' : '<span class="no">Avbrutt</span>'}</td>
          </tr>`).join('')}</tbody></table>` : '<div class="empty">Ingen økter ennå.</div>'}
      </div>`;
  }

  function heatmap() {
    const goal = S.progress.dailyGoal, days = S.daily;
    const first = new Date(days[0].date + 'T00:00');
    const lead = (first.getDay() + 6) % 7, todayKey = dateKey(new Date());
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<div class="hm future"></div>');
    for (const d of days) {
      const r = d.minutes / goal;
      const lvl = d.minutes === 0 ? '' : r < 0.5 ? 'l1' : r < 1 ? 'l2' : r < 2 ? 'l3' : 'l4';
      const dt = new Date(d.date + 'T00:00');
      cells.push(`<div class="hm ${lvl} ${d.date === todayKey ? 'today' : ''}" title="${DAYS_SHORT[dt.getDay()]} ${fmtDate(dt)}: ${fmtMin(d.minutes)}"></div>`);
    }
    while (cells.length % 7) cells.push('<div class="hm future"></div>');
    return `<div class="heatmap">${cells.join('')}</div>`;
  }

  function weekBars() {
    const goal = S.progress.dailyGoal, today = new Date();
    const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const map = Object.fromEntries(S.daily.map((d) => [d.date, d.minutes]));
    const vals = DAY_KEYS.map((_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return { d, m: map[dateKey(d)] || 0 }; });
    const max = Math.max(goal * 1.4, ...vals.map((v) => v.m));
    const BAR = 120, BASE = 24;
    return `<div class="week-bars">
      <div class="goal-line" style="bottom:${BASE + Math.round(BAR * goal / max)}px"><span>mål</span></div>
      ${vals.map((v, i) => `<div class="wb ${sameDay(v.d, today) ? 'today' : ''}">
        <div class="val">${v.m ? fmtMin(v.m) : ''}</div>
        <div class="col ${v.m >= goal ? '' : 'miss'}" style="height:${Math.max(2, Math.round(BAR * v.m / max))}px"></div>
        <div class="lbl">${DAY_LBL[i]}</div></div>`).join('')}
    </div>`;
  }

  // ================================================================== Innstillinger
  function viewSettings() {
    const st = S.settings;
    const setting = (ic, title, desc, control) => `<div class="setting"><span class="s-ico">${icon(ic)}</span>
      <div class="s-text"><div class="s-title">${title}</div><div class="s-desc">${desc}</div></div>${control}</div>`;
    return `${head('Innstillinger')}
      <div class="section-title" style="margin-top:0">Fokusøkter</div>
      ${setting('target', 'Dagsmål', 'Minutter fokus per dag for å holde streaken i live.', `<input type="number" class="num-box" id="s-goal" min="5" max="960" value="${st.dailyGoalMinutes}">`)}
      ${setting('clock', 'Standard varighet', 'Hvor lang en ny økt er før du justerer den.', `<input type="number" class="num-box" id="s-default" min="5" max="720" value="${st.defaultMinutes}">`)}
      ${setting('lock', 'Streng modus som standard', 'Nye økter starter med streng modus slått på.', `<span class="switch violet"><input type="checkbox" id="s-strict" ${st.strictByDefault ? 'checked' : ''}><span class="knob"></span></span>`)}

      <div class="section-title">Utseende</div>
      ${setting('meadow', 'Levende eng', 'Gress og blomster beveger seg i vinden. Slå av for å spare strøm på bærbar PC.', `<span class="switch"><input type="checkbox" id="s-animate" ${prefs.animate ? 'checked' : ''}><span class="knob"></span></span>`)}

      <div class="section-title">Generelt</div>
      ${isApp ? setting('power', isMac ? 'Start Fokus ved innlogging' : 'Start Fokus når Windows starter',
        isMac ? 'Fokus legger seg i menylinjen og varsler når økter starter og slutter.' : 'Fokus legger seg ved klokka og varsler når økter starter og slutter.',
        `<span class="switch"><input type="checkbox" id="s-autostart" ${host$.autostart ? 'checked' : ''}><span class="knob"></span></span>`) : ''}
      ${isApp ? setting('download', 'Oppdateringer', host$.updateState || (host$.update ? `Versjon ${esc(host$.update)} er klar.${isMac ? ' Last ned den nye DMG-en og erstatt Fokus i Programmer.' : ''}` : `Installert versjon: ${esc(host$.version || S.version)}`),
        host$.update ? `<button class="btn accent" data-action="update-install">${isMac ? 'Last ned' : 'Oppdater nå'}</button>` : `<button class="btn" data-action="update-check">Se etter oppdateringer</button>`) : ''}
      <div class="section-title">Nettleserutvidelse</div>
      ${extensionCard()}

      ${setting('info', 'Om Fokus', `Versjon ${esc(S.version)}${S.dev ? ' (utviklermodus)' : ''}. Vakten kjører i bakgrunnen, så blokkeringen fortsetter selv om vinduet er lukket. Data ligger i ${S.platform === 'mac' ? '/Library/Application Support/Fokus' : 'C:\\ProgramData\\Fokus'}.`, '')}
      ${setting('trash', 'Avinstaller', S.platform === 'mac' ? 'Velg Fokus → Avinstaller Fokus … i menylinjen øverst. Du velger selv om historikken skal beholdes.' : 'Gjøres fra Windows: Innstillinger → Apper → Fokus. Du velger selv om historikken skal beholdes.', '')}`;
  }

  function extensionCard() {
    const ok = S.extensionConnected;
    const step = (n, text, btns = '') => `<div class="ext-step"><span class="ext-n">${n}</span><span class="spacer">${text}</span>${btns}</div>`;
    return `<div class="setting ext-card">
      <span class="s-ico">${icon('globe')}</span>
      <div class="s-text">
        <div class="s-title">Fokus i Chrome og Edge ${ok ? `<span class="tag live" style="margin-left:6px">${icon('check')}Tilkoblet</span>` : ''}</div>
        <div class="s-desc">Viser en egen Fokus-side med engen din når en blokkert nettside åpnes – i stedet for «ingen internettforbindelse» – og teller forsøkene.</div>
        ${ok ? '' : `<div class="ext-steps">
          ${step(1, 'Åpne utvidelsessiden i nettleseren din', isApp ? `<button class="btn sm" data-action="ext-open" data-b="chrome">Chrome</button><button class="btn sm" data-action="ext-open" data-b="edge">Edge</button>` : '<code>chrome://extensions</code>')}
          ${step(2, 'Slå på <b>Utviklermodus</b>')}
          ${step(3, 'Trykk <b>Last inn upakket</b> og velg Fokus-mappen', isApp ? `<button class="btn sm" data-action="ext-copy">Kopier mappesti</button><button class="btn sm" data-action="ext-folder">${isMac ? 'Vis i Finder' : 'Vis mappen'}</button>` : `<code>${S.platform === 'mac' ? '/Library/Application Support/Fokus/Nettleserutvidelse' : 'C:\\Program Files\\Fokus\\Nettleserutvidelse'}</code>`)}
        </div>`}
      </div>
    </div>`;
  }

  const VIEWS = { hjem: viewHome, eng: viewMeadow, lister: viewLists, plan: viewPlan, fremgang: viewProgress, innstillinger: viewSettings };

  // ================================================================== Timer
  function tick() {
    const s = S?.session;
    if (!s) { bud.progress = 0; return; }
    const now = Date.now();
    const start = new Date(s.start).getTime(), end = new Date(s.plannedEnd).getTime();
    const left = (end - now) / 1000;
    const frac = Math.min(1, Math.max(0, (now - start) / (end - start)));
    bud.progress = frac;
    const clock = fmtClock(left);
    const t = $('#ring-time'); if (t) t.textContent = clock;
    const nt = $('#nav-timer'); if (nt) nt.textContent = clock;
    const tt = $('#tb-timer'); if (tt) tt.textContent = '· ' + clock;
    const ring = $('#ring');
    if (ring) ring.setAttribute('stroke-dashoffset', (Number(ring.dataset.c) * (1 - frac)).toFixed(1));
    const el = $('#elapsed');
    if (el) el.textContent = fmtMin(Math.max(0, Math.floor((Math.min(now, end) - start) / 60000) - (s.pausedMinutes || 0)));
    const q = $('#quote'); if (q) q.textContent = QUOTES[Math.floor(now / 45000) % QUOTES.length];
    document.title = left > 0 ? `${clock} · Fokus` : 'Fokus';
    if (left <= 0 && !tick.pending) { tick.pending = true; setTimeout(() => { tick.pending = false; refresh(); }, 1200); }
  }

  // ================================================================== Feiring og varsler
  function seenSet() { try { return new Set(JSON.parse(localStorage.getItem('fokus.seenAch') || 'null') || []); } catch { return new Set(); } }
  function saveSeen(set) { try { localStorage.setItem('fokus.seenAch', JSON.stringify([...set])); } catch { } }

  function detectEvents(prev, s) {
    const seen = seenSet();
    if (!prev) {
      if (localStorage.getItem('fokus.seenAch') == null) { s.achievements.filter((a) => a.unlockedAt).forEach((a) => seen.add(a.id)); saveSeen(seen); }
      return;
    }
    const fresh = s.achievements.filter((a) => a.unlockedAt && !seen.has(a.id));
    fresh.forEach((a) => seen.add(a.id));
    saveSeen(seen);

    if (prev.session && (!s.session || s.session.id !== prev.session.id)) {
      document.title = 'Fokus';
      const rec = s.history.find((h) => h.id === prev.session.id);
      if (rec && rec.completed) { celebrate(rec, prev, s, fresh); return; }
      if (rec) toast(`«${esc(rec.name)}» ble avbrutt. En visnet blomst står igjen på engen.`, 'warn');
    }
    fresh.forEach((a) => toast(`Prestasjon låst opp: <b>${esc(a.name)}</b>`, 'gold', ACH_ICON[a.id] || 'star'));
    if (!prev.session && s.session && s.session.kind === 'Scheduled') toast(`Planlagt økt startet: <b>${esc(s.session.name)}</b>`, '', 'calendar');
    if (prev.session && s.session && s.session.blockAttempts > prev.session.blockAttempts) {
      const apps = Object.keys(s.session.attemptsByApp || {});
      toast(`${esc(apps.at(-1) || 'Appen')} er blokkert til ${fmtTime(s.session.plannedEnd)}.`, '', 'shield');
    }
  }

  function celebrate(rec, prev, s, freshAch) {
    const levelUp = s.level.level > prev.level.level;
    const streakUp = s.progress.streakSafeToday && !prev.progress.streakSafeToday;
    const newFlowers = s.garden.flowers.filter((f) => f.sessionId === rec.id && !f.wilted);
    modal = {
      kind: 'celebrate',
      render: () => `<div class="modal-body celebrate">
        <div class="hero"><canvas id="cel-hero" width="1120" height="260"></canvas></div>
        <h2>Økt fullført</h2>
        <div class="muted">${esc(rec.name)} · ${fmtMin(rec.focusMinutes)}${rec.blockAttempts === 0 ? ' · ingen fristelser' : ''}</div>
        <div class="rewards">
          <div class="reward xp"><b>+${rec.xp}</b><span>XP</span></div>
          <div class="reward fl"><b>+${rec.flowersPlanted}</b><span>${rec.flowersPlanted === 1 ? 'blomst' : 'blomster'}</span></div>
          <div class="reward coin"><b>+${rec.coins}</b><span>mynter</span></div>
          ${streakUp ? `<div class="reward fire"><b>${s.progress.streak}</b><span>dagers streak</span></div>` : ''}
        </div>
        ${levelUp ? `<div class="levelup"><b>Nytt nivå: ${s.level.level}</b><div class="small muted">Du er nå «${esc(s.level.title)}»</div></div>` : ''}
        ${freshAch.length ? `<div class="new-achs">${freshAch.map((a) => `<div class="ach"><div class="ai">${icon(ACH_ICON[a.id] || 'star')}</div><div><b>${esc(a.name)}</b><span>${esc(a.description)}</span></div></div>`).join('')}</div>` : ''}
      </div>
      <div class="modal-foot">
        <button class="btn" data-action="see-meadow">${icon('meadow')}Se engen</button>
        <span class="spacer"></span>
        <button class="btn" data-action="close-modal">Ta en pause</button>
        <button class="btn accent" data-action="again">Ny økt</button>
      </div>`,
    };
    drawModal();
    // de nye blomstene på rad i et lite bilde øverst
    const cv = $('#cel-hero');
    if (cv) {
      const ctx = cv.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, cv.height);
      g.addColorStop(0, '#2a3a52'); g.addColorStop(1, '#4f6b3a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
      const tmp = document.createElement('canvas'); tmp.width = 180; tmp.height = 240;
      const n = Math.min(7, newFlowers.length);
      newFlowers.slice(0, n).forEach((f, i) => {
        Meadow.drawSpecimen(tmp, f.species, { paper: false });
        const x = cv.width / 2 + (i - (n - 1) / 2) * 150 - 90;
        ctx.drawImage(tmp, x, 10, 180, 240);
      });
    }
    confetti(levelUp ? 220 : 140);
  }

  function toast(html, cls = '', ic) {
    const el = document.createElement('div');
    el.className = `toast ${cls}`;
    const name = ic || (cls === 'error' ? 'warn' : cls === 'warn' ? 'info' : cls === 'gold' ? 'star' : 'check');
    el.innerHTML = `<span class="t-ico">${icon(name)}</span><div>${cls === 'error' ? esc(html) : html}</div>`;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, cls === 'error' ? 6000 : 4200);
  }

  function confetti(n) {
    const cv = $('#confetti'), ctx = cv.getContext('2d');
    cv.width = innerWidth; cv.height = innerHeight;
    const colors = ['#f7f1e3', '#f2a9c4', '#f0c56a', '#8fd49a', '#a7b4f0', '#ef6b5a'];
    const parts = Array.from({ length: n }, () => ({
      x: cv.width / 2 + (Math.random() - 0.5) * 240, y: cv.height * 0.32, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 3,
      r: Math.random() * 5 + 4, c: colors[(Math.random() * colors.length) | 0], a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.25,
    }));
    const t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      const life = (t - t0) / 2800;
      for (const p of parts) {
        p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - life); ctx.translate(p.x, p.y); ctx.rotate(p.a);
        ctx.fillStyle = p.c; ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      if (life < 1) requestAnimationFrame(frame); else ctx.clearRect(0, 0, cv.width, cv.height);
    })(t0);
  }

  // ================================================================== Modal
  function drawModal() {
    const scrollTop = $('.modal')?.scrollTop || 0;
    $('#modal-root').innerHTML = modal ? `<div class="modal-backdrop" data-action="backdrop"><div class="modal">${modal.render()}</div></div>` : '';
    const m = $('.modal'); if (m) m.scrollTop = scrollTop;
  }
  function closeModal() { modal = null; drawModal(); }
  function redrawModalKeepFocus(id) {
    drawModal();
    const el = document.getElementById(id);
    if (el) { el.focus(); const v = el.value; el.value = ''; el.value = v; }
  }
  function confirmModal(title, text, okLabel, okAction, danger = false) {
    modal = {
      kind: 'confirm',
      render: () => `<div class="modal-body"><h2>${title}</h2><p class="muted">${text}</p></div>
        <div class="modal-foot"><span class="spacer"></span>
          <button class="btn ${danger ? '' : 'accent'}" data-action="${okAction}">${okLabel}</button>
          <button class="btn ${danger ? 'accent' : ''}" data-action="close-modal">${danger ? 'Fortsett å fokusere' : 'Avbryt'}</button></div>`,
    };
    drawModal();
  }

  // ================================================================== Handlinger
  const ACTIONS = {
    retry: () => refresh(),
    goto: (el, e) => { e.preventDefault(); setView(el.dataset.view); },
    dur: (el) => { ui.minutes = Number(el.dataset.min); render(true); },
    'pick-list': (el) => {
      const id = el.dataset.id;
      ui.listIds = ui.listIds.includes(id) ? ui.listIds.filter((x) => x !== id) : [...ui.listIds, id];
      render(true);
    },
    start: async () => {
      const ok = await act('session/start', { minutes: ui.minutes, listIds: ui.listIds, strict: ui.strict, name: ui.name });
      if (ok) { ui.name = ''; toast('Fokusøkt startet. En ny knopp vokser i engen.', '', 'meadow'); }
    },
    stop: () => {
      const s = S.session, done = Math.floor((Date.now() - new Date(s.start)) / 60000);
      confirmModal('Avbryte økta?', `Du har fokusert i ${fmtMin(done)}. Avbryter du nå, får du ingen XP eller mynter – og knoppen visner.${s.kind === 'Scheduled' ? ' Den planlagte økta hoppes over resten av dagen.' : ''}`,
        'Avbryt økta', 'stop-confirm', true);
    },
    'stop-confirm': async () => { closeModal(); await act('session/stop'); },
    extend: (el) => act('session/extend', { minutes: Number(el.dataset.min) }, `Forlenget med ${el.dataset.min} min`),
    again: () => { closeModal(); setView('hjem'); },
    'see-meadow': () => { closeModal(); setView('eng'); },

    herbarium: () => openHerbarium(),
    'close-drawer': (el, e) => { if (el.classList.contains('drawer-backdrop') && e.target !== el) return; drawer = null; drawDrawer(); },
    discover: async (el) => {
      const sp = S.garden.species.find((s) => s.id === el.dataset.id);
      const ok = await act('garden/discover', { id: sp.id });
      if (ok) {
        toast(`Du oppdaget <b>${esc(sp.name)}</b>. Den kan nå vokse frem etter øktene dine.`, 'gold', 'sparkle');
        confetti(90);
        drawDrawer();
      }
    },

    'preset-list': async (el) => {
      const p = PRESETS[Number(el.dataset.i)];
      if (S.lists.some((l) => l.name === p.key)) { toast(`Du har allerede en liste som heter «${esc(p.key)}».`, 'warn'); return; }
      await act('lists', { id: '', name: p.key, icon: p.emoji, apps: p.apps, sites: p.sites }, `«${esc(p.key)}» er lagt til`);
    },
    'new-list': () => openListEditor(null),
    'edit-list': (el) => openListEditor(S.lists.find((l) => l.id === el.dataset.id)),
    'm-icon': (el) => { modal.ed.icon = el.dataset.icon; drawModal(); },
    'm-add-site': () => { addSites(modal.ed, modal.ed.siteDraft); modal.ed.siteDraft = ''; redrawModalKeepFocus('m-site'); },
    'm-rm-site': (el) => { modal.ed.sites.splice(Number(el.dataset.i), 1); drawModal(); },
    'm-add-app': () => { addApp(modal.ed, modal.ed.appDraft); modal.ed.appDraft = ''; redrawModalKeepFocus('m-app'); },
    'm-sugg-app': (el) => { addApp(modal.ed, el.dataset.app); drawModal(); },
    'm-rm-app': (el) => { modal.ed.apps.splice(Number(el.dataset.i), 1); drawModal(); },
    'm-procs': async () => {
      try { modal.ed.procs = await api('processes'); drawModal(); $('#m-procfilter')?.focus(); }
      catch (e) { toast(e.message, 'error'); }
    },
    'm-pick-proc': (el) => { addApp(modal.ed, el.dataset.app); drawModal(); },
    'm-save-list': async () => {
      const ed = modal.ed;
      if (ed.siteDraft) addSites(ed, ed.siteDraft);
      if (ed.appDraft) addApp(ed, ed.appDraft);
      if (await act('lists', { id: ed.id, name: ed.name, icon: ed.icon, apps: ed.apps, sites: ed.sites }, 'Lista er lagret')) closeModal();
    },
    'm-delete-list': async () => {
      if (!confirmInline('m-delete-list')) return;
      if (await act('lists/delete', { id: modal.ed.id }, 'Lista er slettet')) closeModal();
    },

    'new-sched': () => { if (!S.lists.length) { toast('Lag en blokkliste først.', 'warn'); return; } openSchedEditor(null); },
    'edit-sched': (el) => openSchedEditor(S.schedules.find((s) => s.id === el.dataset.id)),
    'm-day': (el) => { const d = el.dataset.day, ed = modal.ed; ed.days = ed.days.includes(d) ? ed.days.filter((x) => x !== d) : [...ed.days, d]; drawModal(); },
    'm-days': (el) => { modal.ed.days = el.dataset.set === 'all' ? [...DAY_KEYS] : DAY_KEYS.slice(0, 5); drawModal(); },
    'm-slist': (el) => { const id = el.dataset.id, ed = modal.ed; ed.listIds = ed.listIds.includes(id) ? ed.listIds.filter((x) => x !== id) : [...ed.listIds, id]; drawModal(); },
    'm-save-sched': async () => {
      const ed = modal.ed;
      if (await act('schedules', { id: ed.id, name: ed.name, enabled: ed.enabled, days: ed.days, start: ed.start, end: ed.end, listIds: ed.listIds, strict: ed.strict }, 'Timeplanen er lagret')) closeModal();
    },
    'm-delete-sched': async () => {
      if (!confirmInline('m-delete-sched')) return;
      if (await act('schedules/delete', { id: modal.ed.id }, 'Slettet')) closeModal();
    },
    skip: (el) => act('schedules/skip', { id: el.dataset.id }, 'Hoppes over'),
    unskip: (el) => act('schedules/unskip', { id: el.dataset.id }),

    'ext-open': (el) => host('ext-open:' + el.dataset.b),
    'ext-copy': () => host('ext-copy'),
    'ext-folder': () => host('ext-folder'),

    'update-check': () => { host$.updateState = 'Ser etter oppdateringer …'; host('update-check'); render(true); },
    'update-install': () => isMac ? host('update-install') : confirmModal(`Oppdatere til ${esc(host$.update)}?`, 'Fokus lastes ned fra GitHub og installeres. Windows spør om administratortilgang, og appen starter på nytt. Historikken din beholdes.', 'Oppdater', 'update-go'),
    'update-go': () => { closeModal(); host('update-install'); },

    'close-modal': () => closeModal(),
    backdrop: (el, e) => { if (e.target === el && modal?.kind !== 'celebrate') closeModal(); },
  };

  function confirmInline(action) {
    const btn = document.querySelector(`[data-action="${action}"]`);
    if (btn?.dataset.armed) return true;
    if (btn) { btn.dataset.armed = '1'; btn.textContent = 'Trykk igjen for å slette'; }
    return false;
  }

  function setView(v) {
    view = v;
    try { localStorage.setItem('fokus.view', v); } catch { }
    render(true);
    $('#main').scrollTo(0, 0);
  }

  async function saveSettings() {
    const goal = Number($('#s-goal')?.value), def = Number($('#s-default')?.value);
    if (!(goal >= 5) || !(def >= 1)) return;
    await act('settings', { dailyGoalMinutes: goal, defaultMinutes: def, strictByDefault: !!$('#s-strict')?.checked }, 'Lagret');
    ui.minutes = null; ui.strict = null;
  }

  // ------------------------------------------------------------------ Hendelser
  document.addEventListener('click', (e) => {
    const win = e.target.closest('[data-win]');
    if (win) { host(win.dataset.win); return; }
    if (e.target.closest('#tb-update')) { ACTIONS['update-install'](); return; }
    const nav = e.target.closest('.nav-item');
    if (nav) { setView(nav.dataset.view); return; }
    const el = e.target.closest('[data-action]');
    if (!el || el.matches('input')) return;
    const fn = ACTIONS[el.dataset.action];
    if (fn) fn(el, e);
  });

  // Dra vinduet i tittellinjen; dobbeltklikk maksimerer
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !e.target.closest('.tb-drag')) return;
    if (e.detail === 2) host('max'); else host('drag');
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.action === 'toggle-sched') {
      const s = S.schedules.find((x) => x.id === t.dataset.id);
      act('schedules', { ...s, enabled: t.checked }, t.checked ? 'Slått på' : 'Slått av');
      return;
    }
    switch (t.id) {
      case 'f-strict': ui.strict = t.checked; render(true); break;
      case 'f-range': ui.minutes = Number(t.value); render(true); break;
      case 'm-sstrict': modal.ed.strict = t.checked; break;
      case 'm-senabled': modal.ed.enabled = t.checked; break;
      case 'm-start': modal.ed.start = t.value; break;
      case 'm-end': modal.ed.end = t.value; break;
      case 's-goal': case 's-default': case 's-strict': saveSettings(); break;
      case 's-animate': prefs.animate = t.checked; try { localStorage.setItem('fokus.animate', t.checked ? '1' : '0'); } catch { } break;
      case 's-autostart': host('autostart:' + (t.checked ? '1' : '0')); break;
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    switch (t.id) {
      case 'f-name': ui.name = t.value; break;
      case 'f-range': {
        ui.minutes = Number(t.value);
        t.style.setProperty('--p', `${((t.value - t.min) / (t.max - t.min)) * 100}%`);
        $('#f-dur').innerHTML = `${ui.minutes}<span>min</span>`;
        $('#f-end').textContent = fmtTime(new Date(Date.now() + ui.minutes * 60000));
        $('#f-xp').textContent = `+${xpPreview(ui.minutes, ui.strict)} XP`;
        $('#f-fl').textContent = flowersPreview(ui.minutes);
        break;
      }
      case 'm-name': modal.ed.name = t.value; break;
      case 'm-site': modal.ed.siteDraft = t.value; break;
      case 'm-app': modal.ed.appDraft = t.value; break;
      case 'm-sname': modal.ed.name = t.value; break;
      case 'm-start': modal.ed.start = t.value; break;
      case 'm-end': modal.ed.end = t.value; break;
      case 'm-procfilter': modal.ed.procFilter = t.value; redrawModalKeepFocus('m-procfilter'); break;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (modal && modal.kind !== 'celebrate') { closeModal(); return; }
      if (drawer) { drawer = null; drawDrawer(); return; }
    }
    if (e.key !== 'Enter') return;
    const id = e.target.id;
    if (id === 'm-site') ACTIONS['m-add-site']();
    else if (id === 'm-app') ACTIONS['m-add-app']();
    else if (id === 'f-name' && !S?.session) ACTIONS.start();
    else if (id === 's-goal' || id === 's-default') e.target.blur();
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  // Meldinger fra vertsappen
  if (isApp) {
    const onHost = (data) => {
      const [kind, ...rest] = String(data).split(':');
      const arg = rest.join(':');
      if (kind === 'window') {
        host$.maximized = arg === 'max';
        const b = $('#tb-max');
        if (b) b.innerHTML = host$.maximized
          ? '<svg viewBox="0 0 24 24"><rect x="6.5" y="8.5" width="9" height="9" rx="1.5"/><path d="M9 8.5V7a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-1.5"/></svg>'
          : '<svg viewBox="0 0 24 24"><rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/></svg>';
        return;
      }
      if (kind === 'ext' && arg === 'copied') { toast(isMac ? 'Mappestien er kopiert. Trykk ⌘⇧G i mappevelgeren og lim inn med ⌘V.' : 'Mappestien er kopiert. Lim den inn i mappevelgeren (Ctrl+V).'); return; }
      if (kind === 'autostart') host$.autostart = arg === '1';
      if (kind === 'version') host$.version = arg;
      if (kind === 'update') {
        const [state, ...more] = arg.split(':');
        if (state === 'available') { host$.update = more.join(':'); host$.updateState = ''; }
        else if (state === 'none') { host$.updateState = 'Du har nyeste versjon.'; toast('Du har nyeste versjon av Fokus.'); }
        else if (state === 'downloading') host$.updateState = 'Laster ned …';
        else if (state === 'installing') host$.updateState = 'Installerer …';
        else if (state === 'error') { host$.updateState = ''; toast('Oppdateringen feilet: ' + more.join(':'), 'error'); }
      }
      render(true);
    };
    if (winHost) winHost.addEventListener('message', (e) => onHost(e.data));
    else window.__fokusHost = onHost;
    host('ready');
  }

  // ================================================================== Start
  refresh();
  setInterval(refresh, 2500);
  setInterval(tick, 1000);
})();
