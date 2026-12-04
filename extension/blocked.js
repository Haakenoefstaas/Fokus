'use strict';
(() => {
  const API = 'http://127.0.0.1:47615/api/extension';
  const q = new URLSearchParams(location.search);
  const site = q.get('site') || '';
  const original = q.get('url') || (site ? `https://${site}` : '');
  const $ = (sel) => document.querySelector(sel);
  const pad = (n) => String(n).padStart(2, '0');
  const fmtClock = (sec) => {
    sec = Math.max(0, Math.ceil(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };
  const fmtTime = (d) => { d = new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtMin = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} t${m % 60 ? ` ${m % 60} min` : ''}`);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const QUOTES = [
    'Fristelsen varer i to minutter. Stoltheten varer hele dagen.',
    'Du trenger ikke være motivert – du trenger bare å fortsette.',
    'Engen din vokser mens du jobber.',
    'Fokus er en muskel. Akkurat nå trener du den.',
    'Det du egentlig ville gjøre, ligger i den andre fanen.',
  ];

  let s = null, reported = false, scene = null, sceneKey = '';
  const bud = { progress: 0 };

  $('#back').onclick = () => {
    if (history.length > 2) history.back();
    else chrome.tabs?.getCurrent?.((t) => t && chrome.tabs.update(t.id, { url: 'chrome://newtab/' }));
  };
  $('#go').onclick = () => { if (original) location.href = original; };
  document.title = site ? `${site} – blokkert av Fokus` : 'Blokkert av Fokus';

  async function load() {
    try {
      const res = await fetch(API, { headers: { 'X-Fokus-Ext': '1' }, cache: 'no-store' });
      s = res.ok ? await res.json() : null;
    } catch { s = null; }
    if (s && s.active && !reported && site) {
      reported = true;
      fetch(API + '/attempt', { method: 'POST', headers: { 'X-Fokus-Ext': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ site }) }).catch(() => { });
    }
    paint();
  }

  function paint() {
    const card = $('#card');
    card.classList.toggle('strict', !!(s && s.active && s.strict));
    if (s && window.Meadow) {
      if (!scene) scene = Meadow.mount($('#bg'), { fps: () => 24, budX: 0.5 });
      const key = `${s.flowers.length}|${s.active}`;
      if (key !== sceneKey) {
        sceneKey = key;
        scene.update({ flowers: s.flowers, species: {}, bud: s.active ? bud : null });
      }
    }
    const goBtn = $('#go');
    if (!s) {
      $('#eyebrow').textContent = 'Blokkert';
      $('#title').textContent = site ? `${site} er blokkert.` : 'Denne siden er blokkert.';
      $('#sub').textContent = 'Fokus blokkerer denne siden akkurat nå.';
      $('#timer').textContent = '';
      $('#barwrap').hidden = true;
      $('#facts').innerHTML = '';
      goBtn.hidden = true;
      return;
    }
    if (!s.active) {
      $('#eyebrow').textContent = 'Økta er over';
      $('#title').textContent = 'Godt jobbet.';
      $('#sub').textContent = site ? `${site} er ikke blokkert lenger.` : 'Siden er ikke blokkert lenger.';
      $('#timer').textContent = '';
      $('#barwrap').hidden = true;
      $('#facts').innerHTML = '';
      goBtn.hidden = !original;
      goBtn.textContent = site ? `Fortsett til ${site}` : 'Fortsett';
      return;
    }
    goBtn.hidden = true;
    $('#barwrap').hidden = false;
    $('#eyebrow').textContent = s.strict ? 'Blokkert · streng økt' : 'Blokkert';
    $('#title').textContent = site ? `${site} kan vente.` : 'Denne siden kan vente.';
    $('#sub').innerHTML = s.name ? `Du er midt i <b>${esc(s.name)}</b>. Fri igjen ${fmtTime(s.until)}.` : `Fri igjen ${fmtTime(s.until)}.`;
    $('#facts').innerHTML = `
      <div><b>${fmtMin(s.focusedMinutes || 0)}</b><span>fokusert</span></div>
      <div><b>${s.flowersPending || 0}</b><span>blomster venter</span></div>
      <div><b>${s.streak || 0}</b><span>dagers streak</span></div>`;
    tick();
  }

  function tick() {
    if (!s || !s.active) return;
    const now = Date.now(), end = new Date(s.until).getTime(), start = s.start ? new Date(s.start).getTime() : now;
    const left = (end - now) / 1000;
    $('#timer').textContent = fmtClock(left);
    const frac = Math.min(1, Math.max(0, (now - start) / Math.max(1, end - start)));
    $('#bar').style.width = `${(frac * 100).toFixed(1)}%`;
    bud.progress = frac;
    $('#quote').textContent = QUOTES[Math.floor(now / 30000) % QUOTES.length];
    if (left <= 0) load();
  }

  load();
  setInterval(tick, 1000);
  setInterval(load, 15000);
})();
