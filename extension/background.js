importScripts('sites.js', 'core.js');

chrome.runtime.onInstalled.addListener(async () => {
  // Al instalar, o al actualizar desde una versión sin aviso de privacidad.
  const { consent } = await chrome.storage.local.get('consent');
  if (!consent) chrome.runtime.openOptionsPage();
});
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

async function closeTab(tab) {
  // Si es la única pestaña, abre otra para no cerrar la ventana entera.
  const tabs = await chrome.tabs.query({ windowId: tab.windowId });
  if (tabs.length === 1) await chrome.tabs.create({ windowId: tab.windowId });
  await chrome.tabs.remove(tab.id).catch(() => {});
}

// Una visita son las pestañas de una red que siguen abiertas: { [tabId]: momento en que descargó su página, o 0 }
const getVisit = async (site) => (await chrome.storage.session.get(`visit:${site}`))[`visit:${site}`] || {};
const setVisit = (site, visit) => chrome.storage.session.set({ [`visit:${site}`]: visit });

const inside = (tabId, site) => Promise.race([
  chrome.tabs.sendMessage(Number(tabId), 'inside?').then((s) => s === site, () => false),
  new Promise((r) => setTimeout(r, 500, false)),
]);

async function enter({ site, returning }, tab) {
  const visit = await getVisit(site);
  const mine = visit[tab.id];
  // Misma pestaña: recarga, atrás/adelante o cambio de página dentro de la web.
  let ok = mine !== undefined && (returning || Date.now() - mine < 5000);
  if (!ok) {
    const others = Object.keys(visit).filter((id) => Number(id) !== tab.id);
    ok = (await Promise.all(others.map((id) => inside(id, site)))).includes(true);
  }
  if (ok) {
    await setVisit(site, { ...visit, [tab.id]: 0 });
    return { ok };
  }
  const key = `opened:${site}`;
  const { settings, [key]: opened = 0 } = await chrome.storage.local.get(['settings', key]);
  const until = opened + Core.resolve(settings, Object.keys(SITES)).sites[site].minutes * 60000;
  if (Date.now() < until) return { ok, opened, until };
  await chrome.storage.local.set({ [key]: Date.now() });
  await setVisit(site, { [tab.id]: 0 });
  return { ok: true, fresh: true };
}

async function leave({ site }, tab) {
  const visit = await getVisit(site);
  if (tab.id in visit) await setVisit(site, { ...visit, [tab.id]: Date.now() });
}

// De uno en uno, para que dos pestañas a la vez no se pisen.
let queue = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, { tab }, reply) => {
  if (!tab) return;
  const run = { close: closeTab, enter: (t) => enter(msg, t), leave: (t) => leave(msg, t) }[msg.type];
  if (!run) return;
  queue = queue.then(() => run(tab)).then(reply, (e) => { console.error(e); reply(null); });
  return true;
});
