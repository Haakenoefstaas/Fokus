'use strict';
(async () => {
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = document.getElementById('content');
  const s = await chrome.runtime.sendMessage('sync').catch(() => null);
  if (!s) {
    el.innerHTML = `<div class="p-state off"><div class="k">Ikke tilkoblet</div><b>Får ikke kontakt med Fokus</b></div>
      <div class="sub">Sjekk at Fokus er installert på denne PC-en. Blokkeringen via hosts-filen virker uansett.</div>`;
    return;
  }
  if (!s.active) {
    el.innerHTML = `<div class="p-state off"><div class="k">Ingen økt nå</div><b>Alt er åpent</b>
      <div class="p-row"><span><b>${s.streak}</b> dagers streak</span><span><b>${s.flowerCount}</b> blomster</span></div></div>
      <div class="sub">Start en fokusøkt i Fokus-appen, så blokkeres distraksjonene her også.</div>`;
    return;
  }
  const render = () => {
    const left = Math.max(0, Math.ceil((new Date(s.until) - Date.now()) / 1000));
    const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), sec = left % 60;
    el.innerHTML = `<div class="p-state ${s.strict ? 'strict' : ''}"><div class="k">${s.strict ? 'Streng økt' : 'Fokusøkt'}</div>
      <b>${esc(s.name)}</b><div class="p-time">${h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`}</div>
      <div class="p-row"><span><b>${s.sites.length}</b> nettsider blokkert</span><span><b>${s.flowersPending}</b> blomster venter</span></div></div>`;
  };
  render();
  setInterval(render, 1000);
})();
