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
    const now = new Date();
    const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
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
  const xpPreview = (min, strict, attempts = 0) =>
    Math.round(min * (strict ? 1.2 : 1) * (attempts === 0 && min >= 25 ? 1.1 : 1));

  // ================================================================== Data og forhåndsvalg
  const ICONS = ['🎯', '📵', '🎮', '📺', '💬', '📰', '🛒', '🎵', '🧠', '📚', '🚫', '⚡', '🌙', '😴'];
  const SITE_PRESETS = {
    'Sosiale medier': ['facebook.com', 'instagram.com', 'tiktok.com', 'snapchat.com', 'x.com', 'twitter.com', 'reddit.com', 'linkedin.com', 'pinterest.com', 'threads.net', 'bsky.app'],
    'Video': ['youtube.com', 'netflix.com', 'twitch.tv', 'disneyplus.com', 'max.com', 'primevideo.com', 'viaplay.no', 'tv.nrk.no', 'tv2.no'],
    'Nyheter': ['vg.no', 'dagbladet.no', 'nrk.no', 'aftenposten.no', 'e24.no', 'tv2.no', 'nettavisen.no'],
    'Spill': ['store.steampowered.com', 'steamcommunity.com', 'epicgames.com', 'chess.com', 'lichess.org', 'roblox.com', 'poki.com'],
    'Shopping': ['finn.no', 'amazon.com', 'komplett.no', 'elkjop.no', 'temu.com', 'zalando.no', 'ebay.com', 'aliexpress.com'],
  };
  const APP_SUGGESTIONS = ['Discord', 'steam', 'EpicGamesLauncher', 'Battle.net', 'RiotClientServices', 'LeagueClient', 'WhatsApp', 'Telegram', 'Messenger', 'Spotify'];
  const QUOTES = [
    'Én økt om gangen. Det er sånn fjell flyttes.',
    'Fristelsen varer i to minutter. Stoltheten varer hele dagen.',
    'Du trenger ikke føle deg motivert – du trenger bare å begynne.',
    'Telefonen kan vente. Fremtids-deg kan ikke.',
    'Fokus er en muskel. Akkurat nå trener du den.',
    'Små økter blir store resultater.',
    'Dette er tiden som gjør eksamen lettere.',
    'Kjedsomhet er bare hjernen som lader opp.',
    'Hold ut – XP-en venter på den andre siden.',
  ];

  // ================================================================== API
  let token = '';
  try {
    token = localStorage.getItem('fokus.token') || '';
    const m = location.hash.match(/t=([a-f0-9]+)/);
    if (m) { token = m[1]; localStorage.setItem('fokus.token', token); }
  } catch { /* lagring utilgjengelig */ }
  if (location.hash) history.replaceState(null, '', location.pathname);

  async function api(path, body) {
    const opt = { headers: { 'X-Fokus-Token': token } };
    if (body !== undefined) {
      opt.method = 'POST';
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(body);
    }
    const res = await fetch('/api/' + path, opt);
    let data = null;
    try { data = await res.json(); } catch { /* ikke JSON */ }
    if (!res.ok) {
      const err = new Error(data?.error || `Feil ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // ================================================================== Tilstand
  let S = null;              // siste tilstand fra vakten
  let connError = null;
  let view = localStorage.getItem('fokus.view') || 'hjem';
  const ui = { minutes: null, listIds: null, strict: null, name: '', custom: false };
  let lastKey = '';
  let modal = null;          // { render, ... }
  let celebrating = false;

  async function refresh() {
    try {
      applyState(await api('state'));
    } catch (e) {
      connError = e;
      renderConnError();
    }
  }

  function applyState(s) {
    const prev = S;
    S = s;
    connError = null;
    detectEvents(prev, s);
    render();
  }

  async function act(path, body, okMsg) {
    try {
      const s = await api(path, body ?? {});
      if (okMsg) toast(okMsg, '✅');
      applyState(s);
      return true;
    } catch (e) {
      toast(e.message, '⚠️', 'error');
      return false;
    }
  }

  // ================================================================== Rendering
  const TITLES = { hjem: 'Hjem', lister: 'Blokklister', plan: 'Timeplan', fremgang: 'Fremgang', innstillinger: 'Innstillinger' };

  function render(force = false) {
    if (!S) return;
    renderChrome();
    const key = view + JSON.stringify(ui) + JSON.stringify({ ...S, now: 0 });
    if (!force && key === lastKey) return;
    const active = document.activeElement;
    if (!force && active && $('#view').contains(active) && active.matches('input')) return; // ikke forstyrr skriving
    lastKey = key;
    $('#view').innerHTML = (VIEWS[view] || VIEWS.hjem)();
    tick();
  }

  function renderChrome() {
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    $('#view-title').textContent = TITLES[view] || 'Fokus';
    const p = S.progress, L = S.level;
    const fireCls = p.streak > 0 ? (p.streakSafeToday ? 'fire' : 'fire') : 'fire cold';
    $('#top-stats').innerHTML = `
      ${S.dev ? '<span class="stat-pill" title="Utviklermodus">🧪 dev</span>' : ''}
      <span class="stat-pill ${fireCls}" title="Streak: dager på rad du har nådd dagsmålet">🔥 ${p.streak}</span>
      <span class="stat-pill gold" title="Mynter – til basen din (kommer!)">🪙 ${p.coins}</span>
      <span class="stat-pill green" title="${esc(L.title)}">⭐ Nivå ${L.level}</span>`;
    $('#sidebar-level').innerHTML = `
      <div class="mini-level">
        <div class="row"><span class="lvl">Nivå ${L.level}</span><span class="ttl">${esc(L.title)}</span></div>
        <div class="bar"><div style="width:${(100 * L.xpInLevel / L.xpForLevel).toFixed(1)}%"></div></div>
        <div class="small muted" style="margin-top:6px">${L.xpInLevel} / ${L.xpForLevel} XP</div>
      </div>`;
  }

  function renderConnError() {
    const unauthorized = connError?.status === 401;
    $('#view').innerHTML = `
      <div class="card empty" style="max-width:520px;margin:40px auto">
        <div style="font-size:40px">${unauthorized ? '🔑' : '🔌'}</div>
        <h3 style="justify-content:center;margin:10px 0 6px">${unauthorized ? 'Nøkkelen er utdatert' : 'Får ikke kontakt med vakten'}</h3>
        <p class="muted">${unauthorized
          ? 'Lukk dette vinduet og åpne Fokus på nytt fra startmenyen.'
          : 'Bakgrunnsvakten svarer ikke. Åpne Fokus på nytt fra startmenyen – da prøver den å starte vakten.'}</p>
        <button class="btn" data-action="retry">Prøv igjen</button>
      </div>`;
    lastKey = '';
  }

  // ================================================================== Visning: Hjem
  function viewHome() {
    return `<div class="grid home">
      <div>${S.session ? sessionCard() : startCard()}</div>
      <div class="stack">${goalCard()}${upcomingCard()}${eventsCard()}</div>
    </div>`;
  }

  function startCard() {
    const lists = S.lists;
    if (ui.minutes == null) ui.minutes = S.settings.defaultMinutes;
    if (ui.strict == null) ui.strict = S.settings.strictByDefault;
    if (ui.listIds == null) ui.listIds = lists.map((l) => l.id);
    ui.listIds = ui.listIds.filter((id) => lists.some((l) => l.id === id));
    const presets = [25, 50, 90, 120];
    const custom = ui.custom || !presets.includes(ui.minutes);
    const xp = xpPreview(ui.minutes, ui.strict);
    const hour = new Date().getHours();
    const greet = hour < 5 ? 'Sen kveld' : hour < 10 ? 'God morgen' : hour < 17 ? 'Hei' : 'God kveld';

    return `<div class="card hero">
      <h2>${greet}! Klar for en fokusøkt?</h2>
      <div class="card-sub">Velg hvor lenge og hva som skal blokkeres. Resten tar vakten seg av.</div>
      <input class="name-input" id="f-name" maxlength="60" placeholder="Hva skal du jobbe med? (f.eks. Matte 2A)" value="${esc(ui.name)}">

      <div class="label">Varighet</div>
      <div class="chips">
        ${presets.map((m) => `<button class="chip ${!custom && ui.minutes === m ? 'on' : ''}" data-action="dur" data-min="${m}">${fmtMin(m)}</button>`).join('')}
        <button class="chip ${custom ? 'on' : ''}" data-action="dur-custom">Egendefinert</button>
        ${custom ? `<input type="number" class="inline-num" id="f-min" min="1" max="720" value="${ui.minutes}"> <span class="muted" style="align-self:center">min</span>` : ''}
      </div>

      <div class="label">Blokker</div>
      <div class="chips">
        ${lists.length ? lists.map((l) => `<button class="chip ${ui.listIds.includes(l.id) ? 'on' : ''}" data-action="pick-list" data-id="${esc(l.id)}">${esc(l.icon)} ${esc(l.name)}</button>`).join('')
          : '<span class="muted">Du har ingen blokklister ennå. <a href="#" data-action="goto" data-view="lister" style="color:var(--green)">Lag en</a>.</span>'}
      </div>

      <div class="strict-box">
        <label class="switch purple">
          <input type="checkbox" id="f-strict" ${ui.strict ? 'checked' : ''}>
          <span class="track"></span>
          <span class="txt"><b>🔒 Streng modus</b><span>Økta kan ikke avbrytes eller endres før tiden er ute. Gir +20 % XP.</span></span>
        </label>
      </div>

      <div class="start-btn-wrap">
        <button class="btn primary big" data-action="start" ${ui.listIds.length ? '' : 'disabled'}>▶ Start fokus · ${fmtMin(ui.minutes)}</button>
        <div class="reward-preview">Fullfør for opptil <b>+${xp} XP</b> og <b>+${Math.floor(ui.minutes / 5)} 🪙</b></div>
      </div>
    </div>`;
  }

  function sessionCard() {
    const s = S.session;
    const attempts = s.blockAttempts;
    const plannedMin = Math.round((new Date(s.plannedEnd) - new Date(s.start)) / 60000);
    const xp = xpPreview(plannedMin - (s.pausedMinutes || 0), s.strict, attempts);
    const R = 124, C = 2 * Math.PI * R;
    const attemptList = Object.entries(s.attemptsByApp || {}).map(([a, n]) => `${esc(a)} ×${n}`).join(', ');
    return `<div class="card hero session ${s.strict ? 'strict' : ''}">
      <div class="session-glow"></div>
      <div class="session-tags">
        ${s.kind === 'Scheduled' ? '<span class="tag">📅 Planlagt</span>' : '<span class="tag live">● Pågår</span>'}
        ${s.strict ? '<span class="tag strict">🔒 Streng</span>' : ''}
      </div>
      <div class="session-name">${esc(s.name)}</div>
      <div class="ring-wrap">
        <svg viewBox="0 0 280 280">
          <circle class="ring-bg" cx="140" cy="140" r="${R}" fill="none" stroke-width="14"/>
          <circle class="ring-fg" id="ring" cx="140" cy="140" r="${R}" fill="none" stroke-width="14" stroke-linecap="round"
            stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}" data-c="${C}"/>
        </svg>
        <div class="ring-center">
          <div class="ring-time" id="ring-time">--:--</div>
          <div class="ring-sub">igjen · ferdig ${fmtTime(s.plannedEnd)}</div>
        </div>
      </div>
      <div class="session-stats">
        <div class="mini-stat"><b id="elapsed">0 min</b><span>fokusert</span></div>
        <div class="mini-stat gold"><b>+${xp}</b><span>XP ved fullføring</span></div>
        <div class="mini-stat ${attempts ? 'red' : ''}" title="${attemptList}"><b>${attempts}</b><span>blokkerte forsøk</span></div>
      </div>
      <div class="session-actions">
        <button class="btn" data-action="extend" data-min="5">+5 min</button>
        <button class="btn" data-action="extend" data-min="15">+15 min</button>
        ${s.strict
          ? '<button class="btn" disabled title="Streng økt">🔒 Låst til slutten</button>'
          : '<button class="btn danger" data-action="stop">Avbryt økta</button>'}
      </div>
      <div class="quote" id="quote">${esc(QUOTES[Math.floor(Date.now() / 45000) % QUOTES.length])}</div>
      <div class="label" style="text-align:left">Blokkerer nå</div>
      <div class="chips" style="justify-content:flex-start">
        ${S.block.apps.map((a) => `<span class="chip sm">⚙️ ${esc(a)}</span>`).join('')}
        ${S.block.sites.map((a) => `<span class="chip sm">🌐 ${esc(a)}</span>`).join('')}
      </div>
      ${s.pausedMinutes ? `<div class="small muted" style="margin-top:12px">⏸ ${s.pausedMinutes} min trukket fra (PC-en var av eller i dvale)</div>` : ''}
    </div>`;
  }

  function goalCard() {
    const p = S.progress;
    const pct = Math.min(1, p.todayMinutes / p.dailyGoal);
    const R = 30, C = 2 * Math.PI * R;
    let line;
    if (p.streakSafeToday) line = `<div class="streak-line safe">✅ Dagsmålet er nådd! ${p.streak > 1 ? `Streaken er nå ${p.streak} dager. 🔥` : 'Streaken har startet. 🔥'}</div>`;
    else if (p.streak > 0) line = `<div class="streak-line">🔥 ${p.streak} ${p.streak === 1 ? 'dag' : 'dager'} på rad – fokuser ${fmtMin(p.dailyGoal - p.todayMinutes)} til i dag for å holde streaken!</div>`;
    else line = `<div class="streak-line cold">Nå dagsmålet i dag for å starte en ny streak 🔥</div>`;
    return `<div class="card">
      <h3>🎯 Dagens mål</h3>
      <div class="goal-ring">
        <svg viewBox="0 0 74 74">
          <circle cx="37" cy="37" r="${R}" fill="none" stroke="var(--bg2)" stroke-width="8"/>
          <circle cx="37" cy="37" r="${R}" fill="none" stroke="${pct >= 1 ? 'var(--green)' : 'var(--fire)'}" stroke-width="8" stroke-linecap="round"
            stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}"/>
        </svg>
        <div>
          <div class="big">${fmtMin(p.todayMinutes)}</div>
          <div class="muted">av ${fmtMin(p.dailyGoal)} i dag</div>
        </div>
      </div>
      ${line}
    </div>`;
  }

  function upcomingCard() {
    const items = [];
    for (const s of S.schedules) {
      if (s.activeNow) items.push({ s, at: new Date(S.now), end: s.activeUntil, live: true });
      else if (s.next && s.enabled) items.push({ s, at: new Date(s.next.start), end: s.next.end, skipped: s.next.skipped });
    }
    items.sort((a, b) => a.at - b.at);
    const html = items.slice(0, 4).map((i) => `
      <div class="upcoming-item">
        <div class="when">${i.live ? '<span class="tag live">Nå</span>' : fmtDayTime(i.at)}</div>
        <div class="spacer"><b>${esc(i.s.name)}</b><div class="small muted">til ${fmtTime(i.end)}</div></div>
        ${i.s.strict ? '<span class="tag strict">🔒</span>' : ''}
        ${i.skipped ? '<span class="tag skip">hoppes over</span>' : ''}
      </div>`).join('');
    return `<div class="card">
      <h3>📅 Planlagte økter <span class="spacer"></span><button class="btn sm ghost" data-action="goto" data-view="plan">Timeplan →</button></h3>
      ${html || '<div class="muted small">Ingen planlagte økter. Lag en timeplan, så starter øktene av seg selv.</div>'}
    </div>`;
  }

  function eventsCard() {
    const ev = S.events.slice(0, 12);
    return `<div class="card">
      <h3>🕑 Siste hendelser</h3>
      ${ev.length ? `<div class="events">${ev.map((e) => `<div class="event ${esc(e.type)}"><time>${fmtTime(e.at)}</time><span>${esc(e.text)}</span></div>`).join('')}</div>`
        : '<div class="muted small">Ingenting ennå. Start din første økt! 🌱</div>'}
    </div>`;
  }

  // ================================================================== Visning: Blokklister
  function viewLists() {
    return `<div class="grid lists-grid">
      ${S.lists.map((l) => `<div class="card list-card">
        <div class="list-head">
          <div class="list-icon">${esc(l.icon)}</div>
          <div class="spacer"><div class="list-title">${esc(l.name)}</div>
            <div class="small muted">${l.apps.length} apper · ${l.sites.length} nettsider</div></div>
          <button class="btn sm" data-action="edit-list" data-id="${esc(l.id)}">Rediger</button>
        </div>
        ${l.apps.length ? `<div><div class="list-section">Apper</div><div class="chips">${l.apps.map((a) => `<span class="chip sm">⚙️ ${esc(a)}</span>`).join('')}</div></div>` : ''}
        ${l.sites.length ? `<div><div class="list-section">Nettsider</div><div class="chips">${l.sites.slice(0, 14).map((a) => `<span class="chip sm">🌐 ${esc(a)}</span>`).join('')}${l.sites.length > 14 ? `<span class="chip sm">+${l.sites.length - 14}</span>` : ''}</div></div>` : ''}
        ${!l.apps.length && !l.sites.length ? '<div class="muted small">Tom liste – legg til apper og nettsider.</div>' : ''}
      </div>`).join('')}
      <button class="new-card" data-action="new-list"><span class="plus">＋</span>Ny blokkliste</button>
    </div>
    <div class="card" style="margin-top:16px">
      <h3>💡 Slik fungerer blokkeringen</h3>
      <div class="muted">
        <b>Apper</b> lukkes med en gang de åpnes, så lenge en økt pågår. Hvert forsøk telles – og koster deg bonus-XP-en.<br>
        <b>Nettsider</b> blokkeres for hele maskinen (alle nettlesere). <code>www.</code> og <code>m.</code> blokkeres automatisk.
        Er en side allerede åpen, må du kanskje laste den på nytt før den slutter å virke.
      </div>
    </div>`;
  }

  function openListEditor(list) {
    const ed = list
      ? { ...list, apps: [...list.apps], sites: [...list.sites] }
      : { id: '', name: '', icon: '🎯', apps: [], sites: [] };
    ed.siteDraft = ''; ed.appDraft = ''; ed.procs = null; ed.procFilter = '';
    modal = {
      kind: 'list', ed,
      render: () => `
        <h2>${list ? 'Rediger blokkliste' : 'Ny blokkliste'}</h2>
        <div class="label">Navn</div>
        <input id="m-name" maxlength="60" value="${esc(ed.name)}" placeholder="F.eks. Sosiale medier">
        <div class="label">Ikon</div>
        <div class="icon-pick">${ICONS.map((i) => `<button class="${ed.icon === i ? 'on' : ''}" data-action="m-icon" data-icon="${i}">${i}</button>`).join('')}</div>

        <div class="label">Nettsider (${ed.sites.length})</div>
        <div class="add-row"><input id="m-site" placeholder="f.eks. youtube.com" value="${esc(ed.siteDraft)}"><button class="btn" data-action="m-add-site">Legg til</button></div>
        <div class="presets">${Object.keys(SITE_PRESETS).map((k) => `<button class="chip sm" data-action="m-preset" data-preset="${esc(k)}">＋ ${esc(k)}</button>`).join('')}</div>
        <div class="chips" style="margin-top:10px">${ed.sites.map((s, i) => `<span class="chip sm">🌐 ${esc(s)}<button class="x" data-action="m-rm-site" data-i="${i}" title="Fjern">×</button></span>`).join('')}</div>

        <div class="label">Apper (${ed.apps.length})</div>
        <div class="add-row"><input id="m-app" placeholder="Prosessnavn, f.eks. Discord" value="${esc(ed.appDraft)}"><button class="btn" data-action="m-add-app">Legg til</button></div>
        <div class="presets">
          <button class="chip sm" data-action="m-procs">🔍 Velg fra programmer som kjører</button>
          ${APP_SUGGESTIONS.filter((a) => !ed.apps.some((x) => x.toLowerCase() === a.toLowerCase())).map((a) => `<button class="chip sm" data-action="m-sugg-app" data-app="${esc(a)}">＋ ${esc(a)}</button>`).join('')}
        </div>
        ${ed.procs ? `<input id="m-procfilter" placeholder="Søk …" value="${esc(ed.procFilter)}" style="margin-top:10px">
          <div class="proc-list">${ed.procs.filter((p) => !ed.procFilter || (p.name + p.description).toLowerCase().includes(ed.procFilter.toLowerCase()))
            .map((p) => `<div class="proc" data-action="m-pick-proc" data-app="${esc(p.name)}"><span>${esc(p.description)}</span><small>${esc(p.name)}</small></div>`).join('') || '<div class="empty">Ingen treff</div>'}</div>` : ''}
        <div class="chips" style="margin-top:10px">${ed.apps.map((a, i) => `<span class="chip sm">⚙️ ${esc(a)}<button class="x" data-action="m-rm-app" data-i="${i}" title="Fjern">×</button></span>`).join('')}</div>

        <div class="modal-actions">
          ${list ? '<button class="btn danger" data-action="m-delete-list">Slett</button>' : ''}
          <span class="spacer"></span>
          <button class="btn ghost" data-action="close-modal">Avbryt</button>
          <button class="btn primary" data-action="m-save-list">Lagre</button>
        </div>`,
    };
    drawModal();
    $('#m-name')?.focus();
  }

  function addSites(ed, text) {
    for (const raw of String(text).split(/[\s,;]+/)) {
      let d = raw.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/:?#].*$/, '').replace(/^www\./, '');
      if (!d || !d.includes('.')) continue;
      if (!ed.sites.includes(d)) ed.sites.push(d);
    }
  }
  function addApp(ed, name) {
    let a = String(name).trim().replace(/^"|"$/g, '').split(/[\\/]/).pop().replace(/\.exe$/i, '');
    if (a && !ed.apps.some((x) => x.toLowerCase() === a.toLowerCase())) ed.apps.push(a);
  }

  // ================================================================== Visning: Timeplan
  function viewPlan() {
    const scheds = S.schedules;
    return `<div class="stack">
      <div class="card">
        <div class="row between" style="margin-bottom:14px">
          <h3 style="margin:0">🗓️ Uka di</h3>
          <button class="btn primary" data-action="new-sched">＋ Ny planlagt økt</button>
        </div>
        ${weekGrid(scheds)}
      </div>
      <div class="card">
        <h3>Planlagte økter</h3>
        ${scheds.length ? scheds.map(schedItem).join('') : `<div class="empty">Ingen planlagte økter ennå.<br><span class="small">Eksempel: hverdager 08:15–16:00 med «Sosiale medier» blokkert. Øktene starter og slutter av seg selv – og gir XP.</span></div>`}
      </div>
    </div>`;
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
    const PX = 0.62, H = (to - from) * PX;
    const y = (m) => (m - from) * PX;
    const segs = Array.from({ length: 7 }, () => []);
    for (const s of scheds) {
      const a = mins(s.start), b = mins(s.end);
      for (const day of s.days) {
        const di = DAY_KEYS.indexOf(day);
        if (a < b) segs[di].push({ s, a, b });
        else { segs[di].push({ s, a, b: 24 * 60 }); segs[(di + 1) % 7].push({ s, a: 0, b, cont: true }); }
      }
    }
    const now = new Date();
    const todayIdx = (now.getDay() + 6) % 7;
    const nowM = now.getHours() * 60 + now.getMinutes();
    const hours = [];
    for (let m = from; m <= to; m += 120) hours.push(m);

    return `<div class="week">
      <div></div>${DAY_LBL.map((d, i) => `<div class="week-head ${i === todayIdx ? 'today' : ''}">${d}</div>`).join('')}
      <div class="week-hours" style="height:${H}px">${hours.map((m) => `<div style="top:${y(m)}px">${pad(Math.floor(m / 60) % 24)}</div>`).join('')}</div>
      ${segs.map((list, i) => `<div class="week-col ${i === todayIdx ? 'today' : ''}" style="height:${H}px">
        ${hours.map((m) => `<div class="week-line" style="top:${y(m)}px"></div>`).join('')}
        ${list.filter((g) => g.b > from && g.a < to).map((g) => {
          const top = y(Math.max(g.a, from)), h = Math.max(14, y(Math.min(g.b, to)) - top);
          return `<div class="week-block ${g.s.strict ? 'strict' : ''} ${g.s.enabled ? '' : 'disabled'}" style="top:${top}px;height:${h}px"
                   data-action="edit-sched" data-id="${esc(g.s.id)}" title="${esc(g.s.name)} ${esc(g.s.start)}–${esc(g.s.end)}">
                   ${g.cont ? '' : `${esc(g.s.name)}<br><span style="opacity:.75">${esc(g.s.start)}–${esc(g.s.end)}</span>`}</div>`;
        }).join('')}
        ${i === todayIdx && nowM >= from && nowM <= to ? `<div class="week-now" style="top:${y(nowM)}px"></div>` : ''}
      </div>`).join('')}
    </div>`;
  }

  function schedItem(s) {
    const lists = s.listIds.map((id) => S.lists.find((l) => l.id === id)).filter(Boolean);
    let status = '';
    if (!s.enabled) status = '<span class="tag off">Av</span>';
    else if (s.activeNow) status = `<span class="tag live">● Pågår til ${fmtTime(s.activeUntil)}</span>`;
    else if (s.skippedNow) status = '<span class="tag skip">Hoppet over i dag</span>';
    else if (s.next) status = s.next.skipped ? `<span class="tag skip">Hopper over ${fmtDayTime(s.next.start)}</span>` : `<span class="tag">Neste: ${fmtDayTime(s.next.start)}</span>`;
    const canSkip = s.enabled && !(s.activeNow && s.strict);
    const skipped = (s.next && s.next.skipped) || s.skippedNow;
    return `<div class="sched-item">
      <label class="switch" title="Slå av/på"><input type="checkbox" data-action="toggle-sched" data-id="${esc(s.id)}" ${s.enabled ? 'checked' : ''} ${s.activeNow && s.strict ? 'disabled' : ''}><span class="track"></span></label>
      <div class="sched-time">${esc(s.start)}–${esc(s.end)}</div>
      <div class="spacer">
        <div class="row wrap" style="gap:8px"><b>${esc(s.name)}</b>${s.strict ? '<span class="tag strict">🔒 Streng</span>' : ''}${status}</div>
        <div class="row wrap small muted" style="margin-top:6px;gap:12px">
          <div class="days">${DAY_KEYS.map((d, i) => `<span class="day ${s.days.includes(d) ? 'on' : ''}">${DAY_LBL[i][0]}</span>`).join('')}</div>
          <span>${lists.map((l) => `${esc(l.icon)} ${esc(l.name)}`).join(' · ') || 'Ingen lister'}</span>
        </div>
      </div>
      ${skipped ? `<button class="btn sm" data-action="unskip" data-id="${esc(s.id)}">Angre hopp</button>`
        : canSkip ? `<button class="btn sm ghost" data-action="skip" data-id="${esc(s.id)}">${s.activeNow ? 'Hopp over i dag' : 'Hopp over neste'}</button>` : ''}
      <button class="btn sm" data-action="edit-sched" data-id="${esc(s.id)}">Rediger</button>
    </div>`;
  }

  function openSchedEditor(sched) {
    const ed = sched
      ? { ...sched, days: [...sched.days], listIds: [...sched.listIds] }
      : { id: '', name: '', enabled: true, days: DAY_KEYS.slice(0, 5), start: '08:15', end: '16:00', listIds: S.lists.slice(0, 1).map((l) => l.id), strict: false };
    const locked = sched && sched.activeNow && sched.strict;
    modal = {
      kind: 'sched', ed,
      render: () => `
        <h2>${sched ? 'Rediger planlagt økt' : 'Ny planlagt økt'}</h2>
        ${locked ? '<div class="streak-line" style="margin-top:10px">🔒 Denne strenge økta pågår nå. Du kan endre den når den er ferdig.</div>' : ''}
        <div class="label">Navn</div>
        <input id="m-sname" maxlength="60" value="${esc(ed.name)}" placeholder="F.eks. Skoledag, Kveldslesing">
        <div class="label">Dager</div>
        <div class="row wrap" style="gap:6px">
          ${DAY_KEYS.map((d, i) => `<button class="day ${ed.days.includes(d) ? 'on' : ''}" data-action="m-day" data-day="${d}">${DAY_LBL[i]}</button>`).join('')}
          <span class="spacer"></span>
          <button class="btn sm ghost" data-action="m-days" data-set="weekdays">Hverdager</button>
          <button class="btn sm ghost" data-action="m-days" data-set="all">Alle</button>
        </div>
        <div class="row" style="gap:14px">
          <div class="spacer"><div class="label">Fra</div><input type="time" id="m-start" value="${esc(ed.start)}"></div>
          <div class="spacer"><div class="label">Til</div><input type="time" id="m-end" value="${esc(ed.end)}"></div>
        </div>
        <div class="small muted" style="margin-top:6px">Til-tid før fra-tid betyr over midnatt (f.eks. 23:00–06:00).</div>
        <div class="label">Blokker</div>
        <div class="chips">${S.lists.map((l) => `<button class="chip ${ed.listIds.includes(l.id) ? 'on' : ''}" data-action="m-slist" data-id="${esc(l.id)}">${esc(l.icon)} ${esc(l.name)}</button>`).join('')}</div>
        <div class="strict-box stack">
          <label class="switch purple"><input type="checkbox" id="m-sstrict" ${ed.strict ? 'checked' : ''}><span class="track"></span>
            <span class="txt"><b>🔒 Streng</b><span>Kan ikke avbrytes, hoppes over eller endres mens den pågår.</span></span></label>
          <label class="switch"><input type="checkbox" id="m-senabled" ${ed.enabled ? 'checked' : ''}><span class="track"></span>
            <span class="txt"><b>Aktiv</b><span>Slå av for å pause tidsplanen uten å slette den.</span></span></label>
        </div>
        <div class="modal-actions">
          ${sched && !locked ? '<button class="btn danger" data-action="m-delete-sched">Slett</button>' : ''}
          <span class="spacer"></span>
          <button class="btn ghost" data-action="close-modal">Avbryt</button>
          <button class="btn primary" data-action="m-save-sched" ${locked ? 'disabled' : ''}>Lagre</button>
        </div>`,
    };
    drawModal();
  }

  // ================================================================== Visning: Fremgang
  function viewProgress() {
    const L = S.level, p = S.progress;
    const unlocked = S.achievements.filter((a) => a.unlockedAt).length;
    return `<div class="stack">
      <div class="grid progress-top">
        <div class="card level-card">
          <div class="level-badge">${L.level}</div>
          <div class="spacer">
            <div class="level-title">${esc(L.title)}</div>
            <div class="small muted" style="margin:2px 0 10px">${L.xpTotal} XP totalt${L.nextTitle ? ` · «${esc(L.nextTitle)}» på nivå ${L.nextTitleLevel}` : ''}</div>
            <div class="bar thick"><div style="width:${(100 * L.xpInLevel / L.xpForLevel).toFixed(1)}%"></div></div>
            <div class="small muted" style="margin-top:6px">${L.xpForLevel - L.xpInLevel} XP til nivå ${L.level + 1}</div>
          </div>
        </div>
        <div class="card"><div class="muted small">Streak</div><div class="big-num fire">🔥 ${p.streak}</div><div class="small muted">Lengste: ${p.longestStreak} ${p.longestStreak === 1 ? 'dag' : 'dager'}</div></div>
        <div class="card"><div class="muted small">Fokustid totalt</div><div class="big-num">${fmtHours(p.totalMinutes)} t</div><div class="small muted">${p.totalSessions} økter fullført</div></div>
        <div class="card"><div class="muted small">Mynter</div><div class="big-num gold">🪙 ${p.coins}</div><div class="small muted">Til basen din (kommer!)</div></div>
      </div>

      <div class="grid" style="grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)">
        <div class="card">
          <h3>📆 Siste 20 uker <span class="spacer"></span>
            <span class="legend">Mindre <span class="hm"></span><span class="hm l1"></span><span class="hm l2"></span><span class="hm l3"></span><span class="hm l4"></span> Mer</span></h3>
          ${heatmap()}
          <div class="small muted" style="margin-top:8px">Grønn = dagsmålet (${fmtMin(p.dailyGoal)}) nådd.</div>
        </div>
        <div class="card">
          <h3>📊 Denne uka <span class="spacer"></span><span class="small muted">${fmtMin(p.weekMinutes)}</span></h3>
          ${weekBars()}
        </div>
      </div>

      <div class="card">
        <h3>🏆 Prestasjoner <span class="spacer"></span><span class="small muted">${unlocked} / ${S.achievements.length}</span></h3>
        <div class="ach-grid">${S.achievements.map((a) => `
          <div class="ach ${a.unlockedAt ? '' : 'locked'}" title="${a.unlockedAt ? 'Låst opp ' + fmtDate(a.unlockedAt) : 'Ikke låst opp ennå'}">
            <div class="ico">${a.unlockedAt ? a.icon : '🔒'}</div>
            <div><b>${esc(a.name)}</b><span>${esc(a.description)}</span></div>
          </div>`).join('')}</div>
      </div>

      <div class="card base-teaser">
        <div class="ico">🏰</div>
        <div><b>Basen din kommer snart</b><div class="muted">Hver økt gir mynter. Snart kan du bruke dem til å bygge din egen base – jo mer du fokuserer, jo større blir den. Spar opp!</div></div>
      </div>

      <div class="card">
        <h3>📜 Historikk</h3>
        ${S.history.length ? `<table class="history">
          <thead><tr><th>Dato</th><th>Økt</th><th>Tid</th><th>XP</th><th>🪙</th><th>Forsøk</th><th>Status</th></tr></thead>
          <tbody>${S.history.map((h) => `<tr>
            <td class="num">${fmtDate(h.start)} ${fmtTime(h.start)}</td>
            <td>${esc(h.name)} ${h.strict ? '<span class="tag strict">🔒</span>' : ''} ${h.kind === 'Scheduled' ? '<span class="tag">📅</span>' : ''}</td>
            <td class="num">${fmtMin(h.focusMinutes)}${h.focusMinutes !== h.plannedMinutes ? ` <span class="faint">/ ${fmtMin(h.plannedMinutes)}</span>` : ''}</td>
            <td class="num">${h.xp ? '+' + h.xp : '–'}</td>
            <td class="num">${h.coins ? '+' + h.coins : '–'}</td>
            <td class="num">${h.blockAttempts}</td>
            <td>${h.completed ? '<span class="ok">✓ Fullført</span>' : '<span class="no">✗ Avbrutt</span>'}</td>
          </tr>`).join('')}</tbody></table>` : '<div class="empty">Ingen økter ennå.</div>'}
      </div>
    </div>`;
  }

  function heatmap() {
    const goal = S.progress.dailyGoal;
    const days = S.daily;
    const first = new Date(days[0].date + 'T00:00');
    const lead = (first.getDay() + 6) % 7;
    const todayKey = dateKey(new Date());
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
    const goal = S.progress.dailyGoal;
    const today = new Date();
    const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const map = Object.fromEntries(S.daily.map((d) => [d.date, d.minutes]));
    const vals = DAY_KEYS.map((_, i) => { const d = new Date(monday); d.setDate(monday.getDate() + i); return { d, m: map[dateKey(d)] || 0 }; });
    const max = Math.max(goal * 1.4, ...vals.map((v) => v.m));
    const BAR = 120, BASE = 24; // px: maks søylehøyde og plass til dagnavn under
    return `<div class="week-bars">
      <div class="goal-line" style="bottom:${BASE + Math.round(BAR * goal / max)}px"><span>mål</span></div>
      ${vals.map((v, i) => `<div class="wb ${sameDay(v.d, today) ? 'today' : ''}">
        <div class="val">${v.m ? fmtMin(v.m) : ''}</div>
        <div class="col ${v.m >= goal ? '' : 'miss'}" style="height:${Math.max(3, Math.round(BAR * v.m / max))}px"></div>
        <div class="lbl">${DAY_LBL[i]}</div></div>`).join('')}
    </div>`;
  }

  // ================================================================== Visning: Innstillinger
  function viewSettings() {
    const st = S.settings;
    return `<div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start">
      <div class="card">
        <h3>🎯 Mål og standarder</h3>
        <div class="label">Dagsmål (minutter fokus per dag)</div>
        <input type="number" id="s-goal" min="5" max="960" value="${st.dailyGoalMinutes}">
        <div class="small muted" style="margin-top:6px">Når du når dagsmålet, holder du streaken i live.</div>
        <div class="label">Standard varighet på fokusøkter (min)</div>
        <input type="number" id="s-default" min="1" max="720" value="${st.defaultMinutes}">
        <div class="strict-box">
          <label class="switch purple"><input type="checkbox" id="s-strict" ${st.strictByDefault ? 'checked' : ''}><span class="track"></span>
            <span class="txt"><b>Streng modus som standard</b><span>Nye økter starter med streng modus slått på.</span></span></label>
        </div>
        <div class="modal-actions"><span class="spacer"></span><button class="btn primary" data-action="save-settings">Lagre</button></div>
      </div>
      <div class="stack">
        <div class="card">
          <h3>ℹ️ Om Fokus</h3>
          <div class="muted">
            Versjon ${esc(S.version)}${S.dev ? ' (utviklermodus)' : ''}<br>
            Vakten kjører i bakgrunnen og starter automatisk med Windows. Du kan lukke dette vinduet – blokkeringen fortsetter.<br><br>
            Data lagres i <code>C:\\ProgramData\\Fokus</code>.<br>
            Avinstaller via <b>Innstillinger → Apper → Fokus</b> i Windows.
          </div>
        </div>
        <div class="card">
          <h3>🧮 Slik tjener du XP</h3>
          <div class="muted">
            • 1 XP per minutt i en fullført økt<br>
            • +20 % for streng modus<br>
            • +10 % for økter på 25+ min uten blokkerte forsøk<br>
            • 1 🪙 per 5 minutter<br>
            • Avbrutte økter gir ingenting<br>
            • Tid PC-en er av eller i dvale teller ikke
          </div>
        </div>
      </div>
    </div>`;
  }

  const VIEWS = { hjem: viewHome, lister: viewLists, plan: viewPlan, fremgang: viewProgress, innstillinger: viewSettings };

  // ================================================================== Timer (oppdateres hvert sekund uten å tegne alt på nytt)
  function tick() {
    if (!S?.session) return;
    const s = S.session;
    const now = Date.now();
    const start = new Date(s.start).getTime(), end = new Date(s.plannedEnd).getTime();
    const left = (end - now) / 1000;
    const t = $('#ring-time');
    if (t) t.textContent = fmtClock(left);
    const ring = $('#ring');
    if (ring) {
      const C = Number(ring.dataset.c);
      const frac = Math.min(1, Math.max(0, (now - start) / (end - start)));
      ring.setAttribute('stroke-dashoffset', (C * (1 - frac)).toFixed(1));
    }
    const el = $('#elapsed');
    if (el) el.textContent = fmtMin(Math.max(0, Math.floor((Math.min(now, end) - start) / 60000) - (s.pausedMinutes || 0)));
    const q = $('#quote');
    if (q) q.textContent = QUOTES[Math.floor(now / 45000) % QUOTES.length];
    document.title = left > 0 ? `${fmtClock(left)} · Fokus` : 'Fokus';
    if (left <= 0 && !tick.pending) { tick.pending = true; setTimeout(() => { tick.pending = false; refresh(); }, 1200); }
  }

  // ================================================================== Feiring og varsler
  function seenSet() {
    try { return new Set(JSON.parse(localStorage.getItem('fokus.seenAch') || 'null') || []); } catch { return new Set(); }
  }
  function saveSeen(set) { try { localStorage.setItem('fokus.seenAch', JSON.stringify([...set])); } catch { } }

  function detectEvents(prev, s) {
    const seen = seenSet();
    if (!prev) {
      if (localStorage.getItem('fokus.seenAch') == null) {
        s.achievements.filter((a) => a.unlockedAt).forEach((a) => seen.add(a.id));
        saveSeen(seen);
      }
      if (!s.session) document.title = 'Fokus';
      return;
    }
    const fresh = s.achievements.filter((a) => a.unlockedAt && !seen.has(a.id));
    fresh.forEach((a) => seen.add(a.id));
    saveSeen(seen);

    if (prev.session && (!s.session || s.session.id !== prev.session.id)) {
      document.title = 'Fokus';
      const rec = s.history.find((h) => h.id === prev.session.id);
      if (rec && rec.completed) { celebrate(rec, prev, s, fresh); return; }
      if (rec) toast(`«${rec.name}» ble avbrutt. Ingen XP denne gangen – neste økt sitter! 🌱`, '🌧️');
    }
    fresh.forEach((a) => toast(`Prestasjon låst opp: <b>${esc(a.name)}</b>`, a.icon, 'gold'));
    if (!prev.session && s.session && s.session.kind === 'Scheduled') toast(`Planlagt økt startet: <b>${esc(s.session.name)}</b>`, '📅');
    if (prev.session && s.session && s.session.blockAttempts > prev.session.blockAttempts) {
      const apps = Object.keys(s.session.attemptsByApp || {});
      toast(`Nope! ${esc(apps[apps.length - 1] || 'Appen')} er blokkert til ${fmtTime(s.session.plannedEnd)}. 💪`, '🚫');
    }
  }

  function celebrate(rec, prev, s, freshAch) {
    const levelUp = s.level.level > prev.level.level;
    const streakUp = s.progress.streakSafeToday && !prev.progress.streakSafeToday;
    celebrating = true;
    modal = {
      kind: 'celebrate',
      render: () => `<div class="celebrate">
        <div class="emoji">${levelUp ? '🚀' : rec.strict ? '🏅' : '🎉'}</div>
        <h2>Økt fullført!</h2>
        <div class="muted">${esc(rec.name)} · ${fmtMin(rec.focusMinutes)} fokus${rec.blockAttempts === 0 ? ' · ingen fristelser 🧘' : ''}</div>
        <div class="rewards">
          <div class="reward xp"><b>+${rec.xp}</b><span class="muted small">XP</span></div>
          <div class="reward coin"><b>+${rec.coins}</b><span class="muted small">mynter</span></div>
          ${streakUp ? `<div class="reward fire"><b>🔥 ${s.progress.streak}</b><span class="muted small">dagers streak</span></div>` : ''}
        </div>
        ${levelUp ? `<div class="levelup"><b>⭐ Nytt nivå: ${s.level.level}!</b><div class="muted">Du er nå «${esc(s.level.title)}»</div></div>` : ''}
        ${freshAch.length ? `<div class="new-achs">${freshAch.map((a) => `<div class="ach"><div class="ico">${a.icon}</div><div><b>${esc(a.name)}</b><span>${esc(a.description)}</span></div></div>`).join('')}</div>` : ''}
        <div class="modal-actions" style="justify-content:center">
          <button class="btn" data-action="close-modal">Ta en pause ☕</button>
          <button class="btn primary" data-action="again">Ny økt</button>
        </div></div>`,
    };
    drawModal();
    confetti(levelUp ? 260 : 160);
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('Økt fullført! 🎉', { body: `+${rec.xp} XP og +${rec.coins} mynter`, icon: 'icon.svg' }); } catch { }
    }
  }

  function toast(html, icon = 'ℹ️', cls = '') {
    const el = document.createElement('div');
    el.className = `toast ${cls}`;
    el.innerHTML = `<span class="t-ico">${icon}</span><div>${cls === 'error' ? esc(html) : html}</div>`;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, cls === 'error' ? 6000 : 4500);
  }

  function confetti(n) {
    const cv = $('#confetti');
    const ctx = cv.getContext('2d');
    cv.width = innerWidth; cv.height = innerHeight;
    const colors = ['#3fb950', '#56d364', '#f2b93b', '#ff7a38', '#a78bfa', '#58a6ff', '#ffffff'];
    const parts = Array.from({ length: n }, () => ({
      x: cv.width / 2 + (Math.random() - 0.5) * 200, y: cv.height * 0.35,
      vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 16 - 4,
      r: Math.random() * 6 + 4, c: colors[(Math.random() * colors.length) | 0],
      a: Math.random() * Math.PI, va: (Math.random() - 0.5) * 0.3,
    }));
    const t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, cv.width, cv.height);
      const life = (t - t0) / 2800;
      for (const p of parts) {
        p.vy += 0.38; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va;
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - life); ctx.translate(p.x, p.y); ctx.rotate(p.a);
        ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
      }
      if (life < 1) requestAnimationFrame(frame); else ctx.clearRect(0, 0, cv.width, cv.height);
    })(t0);
  }

  // ================================================================== Modal
  function drawModal() {
    const scrollTop = $('.modal')?.scrollTop || 0;
    $('#modal-root').innerHTML = modal
      ? `<div class="modal-backdrop" data-action="backdrop"><div class="modal">${modal.render()}</div></div>` : '';
    const m = $('.modal');
    if (m) m.scrollTop = scrollTop;
  }
  function closeModal() {
    if (modal?.kind === 'celebrate') celebrating = false;
    modal = null;
    drawModal();
  }
  function redrawModalKeepFocus(focusId) {
    drawModal();
    if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); const v = el.value; el.value = ''; el.value = v; } }
  }

  // ================================================================== Hendelser
  const ACTIONS = {
    retry: () => refresh(),
    goto: (el, e) => { e.preventDefault(); setView(el.dataset.view); },
    dur: (el) => { ui.minutes = Number(el.dataset.min); ui.custom = false; render(true); },
    'dur-custom': () => { ui.custom = true; render(true); $('#f-min')?.focus(); },
    'pick-list': (el) => {
      const id = el.dataset.id;
      ui.listIds = ui.listIds.includes(id) ? ui.listIds.filter((x) => x !== id) : [...ui.listIds, id];
      render(true);
    },
    start: async () => {
      if ('Notification' in window && Notification.permission === 'default') { try { Notification.requestPermission(); } catch { } }
      const ok = await act('session/start', { minutes: ui.minutes, listIds: ui.listIds, strict: ui.strict, name: ui.name });
      if (ok) { ui.name = ''; toast('Fokusøkt startet. Lykke til! 💪', '▶️'); }
    },
    stop: () => {
      const s = S.session;
      const done = Math.floor((Date.now() - new Date(s.start)) / 60000);
      modal = {
        kind: 'confirm',
        render: () => `<h2>Avbryte økta?</h2>
          <p class="muted">Du har fokusert i ${fmtMin(done)}. Avbryter du nå, får du <b>ingen XP eller mynter</b> for denne økta.${s.kind === 'Scheduled' ? ' Den planlagte økta hoppes over resten av dagen.' : ''}</p>
          <div class="modal-actions"><span class="spacer"></span>
            <button class="btn danger" data-action="stop-confirm">Avbryt likevel</button>
            <button class="btn primary" data-action="close-modal">Fortsett å fokusere 💪</button></div>`,
      };
      drawModal();
    },
    'stop-confirm': async () => { closeModal(); await act('session/stop'); },
    extend: (el) => act('session/extend', { minutes: Number(el.dataset.min) }, `Forlenget med ${el.dataset.min} min`),
    again: () => { closeModal(); setView('hjem'); window.scrollTo(0, 0); },

    'new-list': () => openListEditor(null),
    'edit-list': (el) => openListEditor(S.lists.find((l) => l.id === el.dataset.id)),
    'm-icon': (el) => { modal.ed.icon = el.dataset.icon; drawModal(); },
    'm-add-site': () => { addSites(modal.ed, modal.ed.siteDraft); modal.ed.siteDraft = ''; redrawModalKeepFocus('m-site'); },
    'm-rm-site': (el) => { modal.ed.sites.splice(Number(el.dataset.i), 1); drawModal(); },
    'm-preset': (el) => { addSites(modal.ed, SITE_PRESETS[el.dataset.preset].join(' ')); drawModal(); },
    'm-add-app': () => { addApp(modal.ed, modal.ed.appDraft); modal.ed.appDraft = ''; redrawModalKeepFocus('m-app'); },
    'm-sugg-app': (el) => { addApp(modal.ed, el.dataset.app); drawModal(); },
    'm-rm-app': (el) => { modal.ed.apps.splice(Number(el.dataset.i), 1); drawModal(); },
    'm-procs': async () => {
      try { modal.ed.procs = await api('processes'); drawModal(); $('#m-procfilter')?.focus(); }
      catch (e) { toast(e.message, '⚠️', 'error'); }
    },
    'm-pick-proc': (el) => { addApp(modal.ed, el.dataset.app); drawModal(); },
    'm-save-list': async () => {
      const ed = modal.ed;
      if (ed.siteDraft) addSites(ed, ed.siteDraft);
      if (ed.appDraft) addApp(ed, ed.appDraft);
      const ok = await act('lists', { id: ed.id, name: ed.name, icon: ed.icon, apps: ed.apps, sites: ed.sites }, 'Lista er lagret');
      if (ok) closeModal();
    },
    'm-delete-list': async () => {
      if (!confirmInline('m-delete-list')) return;
      const ok = await act('lists/delete', { id: modal.ed.id }, 'Lista er slettet');
      if (ok) closeModal();
    },

    'new-sched': () => {
      if (!S.lists.length) { toast('Lag en blokkliste først.', '💡'); return; }
      openSchedEditor(null);
    },
    'edit-sched': (el) => openSchedEditor(S.schedules.find((s) => s.id === el.dataset.id)),
    'm-day': (el) => {
      const d = el.dataset.day, ed = modal.ed;
      ed.days = ed.days.includes(d) ? ed.days.filter((x) => x !== d) : [...ed.days, d];
      drawModal();
    },
    'm-days': (el) => { modal.ed.days = el.dataset.set === 'all' ? [...DAY_KEYS] : DAY_KEYS.slice(0, 5); drawModal(); },
    'm-slist': (el) => {
      const id = el.dataset.id, ed = modal.ed;
      ed.listIds = ed.listIds.includes(id) ? ed.listIds.filter((x) => x !== id) : [...ed.listIds, id];
      drawModal();
    },
    'm-save-sched': async () => {
      const ed = modal.ed;
      const ok = await act('schedules', { id: ed.id, name: ed.name, enabled: ed.enabled, days: ed.days, start: ed.start, end: ed.end, listIds: ed.listIds, strict: ed.strict }, 'Timeplanen er lagret');
      if (ok) closeModal();
    },
    'm-delete-sched': async () => {
      if (!confirmInline('m-delete-sched')) return;
      const ok = await act('schedules/delete', { id: modal.ed.id }, 'Slettet');
      if (ok) closeModal();
    },
    skip: (el) => act('schedules/skip', { id: el.dataset.id }, 'Hoppes over'),
    unskip: (el) => act('schedules/unskip', { id: el.dataset.id }),

    'save-settings': () => act('settings', {
      dailyGoalMinutes: Number($('#s-goal').value), defaultMinutes: Number($('#s-default').value), strictByDefault: $('#s-strict').checked,
    }, 'Innstillingene er lagret').then((ok) => { if (ok) { ui.minutes = null; ui.strict = null; } }),

    'close-modal': () => closeModal(),
    backdrop: (el, e) => { if (e.target === el && modal?.kind !== 'celebrate') closeModal(); },
  };

  // «Slett» må trykkes to ganger
  function confirmInline(action) {
    const btn = document.querySelector(`[data-action="${action}"]`);
    if (btn && btn.dataset.armed) return true;
    if (btn) { btn.dataset.armed = '1'; btn.textContent = 'Trykk igjen for å slette'; }
    return false;
  }

  function setView(v) {
    view = v;
    try { localStorage.setItem('fokus.view', v); } catch { }
    render(true);
    $('main').scrollTo(0, 0);
  }

  document.addEventListener('click', (e) => {
    const nav = e.target.closest('.nav-item');
    if (nav) { setView(nav.dataset.view); return; }
    const el = e.target.closest('[data-action]');
    if (!el || el.matches('input')) return;
    const fn = ACTIONS[el.dataset.action];
    if (fn) fn(el, e);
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
      case 'f-min': { const v = Math.round(Number(t.value)); if (v >= 1 && v <= 720) ui.minutes = v; render(true); break; }
      case 'm-sstrict': modal.ed.strict = t.checked; break;
      case 'm-senabled': modal.ed.enabled = t.checked; break;
      case 'm-start': modal.ed.start = t.value; break;
      case 'm-end': modal.ed.end = t.value; break;
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    switch (t.id) {
      case 'f-name': ui.name = t.value; break;
      case 'f-min': { const v = Math.round(Number(t.value)); if (v >= 1 && v <= 720) { ui.minutes = v; const b = $('[data-action="start"]'); if (b) b.textContent = `▶ Start fokus · ${fmtMin(v)}`; } break; }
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
    if (e.key === 'Escape' && modal && modal.kind !== 'celebrate') { closeModal(); return; }
    if (e.key !== 'Enter') return;
    const id = e.target.id;
    if (id === 'm-site') ACTIONS['m-add-site']();
    else if (id === 'm-app') ACTIONS['m-add-app']();
    else if (id === 'f-name' && !S?.session) ACTIONS.start();
    else if (id === 'f-min') e.target.blur();
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  // ================================================================== Start
  refresh();
  setInterval(refresh, 2500);
  setInterval(tick, 1000);
})();
