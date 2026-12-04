'use strict';
// Henter blokkeringen fra Fokus-vakten på denne PC-en og sender blokkerte nettsider til en egen side.
// Vakten blokkerer også via hosts-filen, så dette er et pent lag oppå – ikke det eneste.

const API = 'http://127.0.0.1:47615/api/extension';
let syncing = null;
let lastTabSync = 0;

async function fetchStatus() {
  try {
    const res = await fetch(API, { headers: { 'X-Fokus-Ext': '1' }, cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function blockedUrl(site, url) {
  return chrome.runtime.getURL(`blocked.html?site=${encodeURIComponent(site)}&url=${encodeURIComponent(url || '')}`);
}

function siteFor(hostname, sites) {
  const h = hostname.replace(/^www\./, '').toLowerCase();
  return sites.find((s) => h === s || h.endsWith('.' + s)) || null;
}

async function applyRules(sites) {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const key = sites.join(',');
  const { rulesKey } = await chrome.storage.local.get('rulesKey');
  if (rulesKey === key && existing.length === sites.length) return;
  const addRules = sites.map((site, i) => ({
    id: i + 1,
    priority: 1,
    action: { type: 'redirect', redirect: { extensionPath: `/blocked.html?site=${encodeURIComponent(site)}` } },
    condition: { requestDomains: [site], resourceTypes: ['main_frame'] },
  }));
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: existing.map((r) => r.id), addRules });
  await chrome.storage.local.set({ rulesKey: key });
}

// Faner som allerede viser en blokkert side (f.eks. «ingen internettforbindelse» fra hosts-filen)
async function redirectOpenTabs(sites) {
  if (!sites.length) return;
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.url || !/^https?:/.test(tab.url)) continue;
    try {
      const site = siteFor(new URL(tab.url).hostname, sites);
      if (site) await chrome.tabs.update(tab.id, { url: blockedUrl(site, tab.url) });
    } catch { }
  }
}

async function sync() {
  if (syncing) return syncing;
  syncing = (async () => {
    const s = await fetchStatus();
    const sites = s && s.active ? s.sites : [];
    await applyRules(sites);
    await chrome.storage.session.set({ status: s, checkedAt: Date.now() });
    await chrome.action.setBadgeText({ text: s && s.active ? ' ' : '' });
    await chrome.action.setBadgeBackgroundColor({ color: s && s.strict ? '#b9a2ff' : '#8fd49a' });
    await chrome.action.setTitle({ title: !s ? 'Fokus – får ikke kontakt med appen' : s.active ? `Fokus – ${s.name}` : 'Fokus – ingen økt nå' });
    if (sites.length) await redirectOpenTabs(sites);
    return s;
  })().finally(() => { syncing = null; });
  return syncing;
}

chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create('sync', { periodInMinutes: 0.5 }); sync(); });
chrome.runtime.onStartup.addListener(() => { chrome.alarms.create('sync', { periodInMinutes: 0.5 }); sync(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'sync') sync(); });
chrome.tabs.onUpdated.addListener((_id, info) => {
  if (!info.url && info.status !== 'loading') return;
  if (Date.now() - lastTabSync < 5000) return;
  lastTabSync = Date.now();
  sync();
});
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg === 'sync') { sync().then(reply); return true; }
  return false;
});
