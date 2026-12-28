const $ = (id) => document.getElementById(id);
const t = chrome.i18n.getMessage;

document.documentElement.lang = chrome.i18n.getUILanguage();
for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);

let settings, savedTimer;

async function save() {
  await chrome.storage.local.set({ settings });
  $('saved').textContent = t('saved');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => { $('saved').textContent = ''; }, 1500);
}

function siteRow(key) {
  const config = settings.sites[key];
  const on = Object.assign(document.createElement('input'), { type: 'checkbox', id: `on-${key}`, checked: config.on });
  const label = document.createElement('label');
  label.append(on, SITES[key].name);

  const minutes = Object.assign(document.createElement('input'), {
    type: 'number', id: `minutes-${key}`, min: 0, max: 1440, value: config.minutes, ariaLabel: t('minutesFor', SITES[key].name),
  });
  const wait = document.createElement('span');
  wait.append(minutes, 'min');
  wait.hidden = !config.on;

  on.addEventListener('change', () => {
    config.on = on.checked;
    wait.hidden = !on.checked;
    save();
  });
  minutes.addEventListener('change', () => {
    config.minutes = Core.clamp(minutes.value, 0, 1440, config.minutes);
    minutes.value = config.minutes;
    save();
  });

  const li = document.createElement('li');
  li.append(label, wait);
  return li;
}

function showMarks(marks = []) {
  const good = marks.filter((m) => m.useful).length;
  $('marks').textContent = t('marks', [String(good), String(marks.length - good)]);
}

chrome.storage.local.get(['settings', 'marks', 'consent']).then((d) => {
  settings = Core.resolve(d.settings, Object.keys(SITES));
  $('sites').append(...Object.keys(SITES).map(siteRow));
  $('limit').value = settings.limit;
  showMarks(d.marks);
  showConsent(!!d.consent);
});

// Hasta que se acepta el aviso de privacidad, la extensión no lee ni guarda nada.
function showConsent(accepted) {
  $('main').hidden = !accepted;
  $('accept').hidden = accepted;
}
$('accept').addEventListener('click', async () => {
  await chrome.storage.local.set({ consent: Date.now() });
  showConsent(true);
  scrollTo(0, 0);
});

$('limit').addEventListener('change', () => {
  settings.limit = Core.clamp($('limit').value, 1, Core.MAX_LIMIT, settings.limit);
  $('limit').value = settings.limit;
  save();
});
$('forget').addEventListener('click', () => chrome.storage.local.set({ marks: [] }));
chrome.storage.onChanged.addListener((c) => { if (c.marks) showMarks(c.marks.newValue); });
