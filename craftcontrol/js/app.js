
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const date = v => v ? new Date(v).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }) : 'brak';

const LABEL = {
  offline: 'Wyłączony',
  starting: 'Uruchamianie',
  online: 'Działa',
  stopping: 'Zapisywanie',
  error: 'Błąd'
};

let user = null;
let busy = '';
let last = '';

function showError(msg = '') {
  $('#error').textContent = msg;
  $('#error').hidden = !msg;
}

function card(s, detail) {
  const version = Number.isSafeInteger(s.latestWorldVersion) ? `#${s.latestWorldVersion}` : "Nowy świat";

  const button = s.status === 'offline' || s.status === 'error'
  ? ((s.availableAgents || []).length ? s.availableAgents.map(a => `<button class="go" data-act="start" data-id="${esc(s.id)}" data-agent="${esc(a.id)}">Uruchom na ${esc(a.name)}</button>`).join(' ') : '<button class="go" disabled>Brak dostępnego agenta</button>')
  : `<button class="stop" data-act="stop" data-id="${esc(s.id)}" ${s.status === 'online' ? '' : 'disabled'}>Zatrzymaj serwer</button>`;
  
  return `<article class="tile ${detail ? 'tile-detail' : ''}">
    <div class="world-art" aria-hidden="true"><span class="sun"></span><span class="hill h1"></span><span class="hill h2"></span><span class="block-tree"></span><span class="world-tag">JAVA EDITION</span></div>
    <div class="tile-body">
    <div class="head">
      <h2>${esc(s.name)}</h2>
      <span class="status ${esc(s.status)}">${LABEL[s.status] || 'Nieznany stan'}</span>
    </div>
    <dl>
      <dt>Wersja</dt><dd>${esc(s.version)}</dd>
      <dt>Host</dt><dd>${s.host ? esc(s.host.name) : 'nikt'}</dd>
      <dt>Świat</dt><dd>${esc(version)}</dd>
      <dt>Ostatni zapis</dt><dd>${date(s.lastSave)}</dd>
      ${detail ? `<dt>ID serwera</dt><dd><code class="server-id">${esc(s.id)}</code></dd>` : ''}
    </dl>
    <div class="actions">
      ${button}
      ${detail ? '' : `<a href="#/server/${encodeURIComponent(s.id)}">Szczegóły i kopie</a>`}
    </div>
    </div>
  </article>`;
}

function render() {
  let bar = '<a class="logo" href="#/"><span class="logo-block" aria-hidden="true"></span><span>Craft<span class="logo-accent">Control</span><small>WORLD MANAGER</small></span></a>';
  let html;

  if (busy) {
    html = `<p class="panel" role="status">${esc(busy)}</p>`;
  } else if (!user && Api.hasToken()) {
    html = `<div class="panel"><p>Nie udało się sprawdzić sesji.</p><button data-act="retry">Spróbuj ponownie</button></div>`;
  } else if (!user) {
    html = `<section class="panel login"><span class="eyebrow">TWÓJ ŚWIAT, TWÓJ SERWER</span><h1>Zaloguj się</h1><p class="muted">Zarządzaj światami Minecraft z jednego miejsca.</p>
      <form id="login">
        <label>Nazwa użytkownika<input name="username" autocomplete="username" required></label>
        <label>Hasło<input name="password" type="password" autocomplete="current-password" required></label>
        <button class="go">Zaloguj się</button>
      </form>
    </section>`;
  } else {
    bar += `<nav><a href="#/">Moje światy</a><button data-act="help" class="nav-button">Jak to działa?</button></nav>
      <div class="user"><span>${esc(user.name)}</span><button data-act="logout">Wyloguj</button></div>`;

    const servers = Servers.list();
    const route = location.hash.slice(2);

    if (route.startsWith('server/')) {
      const id = decodeURIComponent(route.slice(7));
      const s = servers.find(x => x.id === id);

      html = s
        ? `<a class="back" href="#/">‹ Wszystkie światy</a>` + card(s, true) + (s.latestWorldVersion === null ? `<section class="panel setup"><h2>Przygotuj komputer hostujący</h2><p>Skopiuj ID serwera, przygotuj osobny folder z właściwą wersją Minecraft i dopisz ID do lokalnej konfiguracji agenta. Nie kopiuj dotychczasowego świata.</p><code class="server-id">${esc(s.id)}</code><p><button data-act="help">Instrukcja konfiguracji</button></p></section>` : '') + `<section class="panel">
            <h2>Kopie zapasowe (maks. 3)</h2>
            <p>Przywrócenie tworzy nową wersję. Dotychczasowy zapis pozostaje w historii. Limit archiwum: 32 MiB.</p>
            <ul>${(s.backups || []).map(b => `<li>${Number.isSafeInteger(b.version) ? `#${esc(b.version)} — ` : ''}${date(b.createdAt)}, ${esc(b.sizeMB)} MB ${b.version === s.latestWorldVersion && Number.isSafeInteger(b.version) ? '<strong>(aktualna)</strong>' : s.canRestore && Number.isSafeInteger(b.version) && Number.isSafeInteger(s.latestWorldVersion) && b.version < s.latestWorldVersion ? `<button data-act="restore-world" data-id="${esc(s.id)}" data-version="${esc(b.version)}" ${s.status === 'offline' ? '' : 'disabled'}>Przywróć</button>` : ''}</li>`).join('')}</ul>
          </section>` + (s.canRestore ? `<section class="panel">
            <h2>Import świata Minecraft</h2>
            <p>Wybierz ZIP z jednym światem Java Edition (level.dat w folderze świata lub w głównym katalogu archiwum). Maks. 32 MiB. Import utworzy nową wersję, nie usunie poprzednich kopii.</p>
            <button data-act="import-world" data-id="${esc(s.id)}" ${s.status === 'offline' ? '' : 'disabled'}>Wybierz ZIP i importuj</button>
          </section>` : '')
        : '<p>Nie ma takiego serwera. <a href="#/">Wróć do listy</a></p>';
    } else {
      html = `<section class="hero"><div class="hero-content"><span class="eyebrow">CRAFTCONTROL / JAVA EDITION</span><h1>Twoje światy.<br>Twoje zasady.</h1><p>Uruchamiaj Minecraft na wybranym komputerze. Światy zapisują się w chmurze po zatrzymaniu.</p><button data-act="create-server" class="go">+ Dodaj serwer</button></div><div class="hero-land" aria-hidden="true"><span class="sun"></span><span class="hill h1"></span><span class="hill h2"></span><span class="block-tree"></span></div></section>
        <div class="section-head"><div><span class="eyebrow">TWOJA BIBLIOTEKA</span><h2>Moje serwery</h2></div><span class="muted">${servers.length} świat(y) · ${servers.filter(s => s.status === 'online').length} online</span></div>
        <div class="grid">${servers.map(s => card(s)).join('') || '<section class="panel">Nie masz jeszcze serwerów. Dodaj pierwszy świat.</section>'}</div>
        <section class="panel tip"><h2>Gotowy do gry?</h2><p>Włącz agenta na wybranym komputerze, a następnie uruchom świat. Po grze zatrzymaj serwer i poczekaj na zapis, zanim wyłączysz agenta.</p><button data-act="help">Instrukcja konfiguracji</button></section>`;
    }
  }

  $('#demo').hidden = true;
  document.body.classList.toggle('guest', !user);

  if (bar + html !== last) {
    last = bar + html;
    $('#bar').innerHTML = bar;
    $('#view').innerHTML = html;
  }
}

async function run(label, task) {
  busy = label;
  showError();
  render();

  try {
    await task();
  } catch (e) {
    showError(e.message);
  }

  busy = '';
  last = '';
  render();
}

const restore = () => run('Sprawdzanie sesji…', async () => {
  user = await Api.me();
  await Servers.refresh();
});

document.addEventListener('submit', e => {
  if (e.target.id === 'create-form') {
    e.preventDefault();
    if (busy || !user) return;
    const f = new FormData(e.target);
    const name = String(f.get('name') || '').trim(), version = String(f.get('version') || '').trim(), source = String(f.get('source') || '') || null;
    if (!name || !version || name.length > 64 || version.length > 64) { $('#create-error').textContent = 'Wpisz nazwę i wersję (1–64 znaki).'; return; }
    if (source && !Servers.list().some(s => s.canRestore && s.id === source)) { $('#create-error').textContent = 'Nie można udostępnić na podstawie tego serwera.'; return; }
    $('#create-dialog').close();
    return run('Tworzenie serwera…', async () => {
      const result = await Api.createServer(name, version, source);
      await Servers.refresh();
      location.hash = '#/server/' + encodeURIComponent(result.server.id);
    });
  }
  if (e.target.id !== 'login') return;

  e.preventDefault();
  const f = new FormData(e.target);

  run('Logowanie…', async () => {
    user = await Api.login(f.get('username'), f.get('password'));
    await Servers.refresh();
    location.hash = '#/';
  });
});

document.addEventListener('click', e => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;

  const { act, id } = b.dataset;

  if (act === 'retry') return restore();
  if (act === 'help') { $('#help-dialog').showModal(); return; }
  if (act === 'create-server') {
    if (busy || !user) return;
    const form = $('#create-form');
    form.reset();
    $('#share-source').innerHTML = '<option value="">Tylko ja</option>' + Servers.list().filter(s => s.canRestore).map(s => `<option value="${esc(s.id)}">Współwłaściciele: ${esc(s.name)}</option>`).join('');
    $('#create-dialog').showModal();
    return;
  }

  if (act === 'logout') {
    return run('Wylogowywanie…', async () => {
      try {
        await Api.logout();
      } finally {
        user = null;
        Servers.refresh().catch(() => {});
      }
    });
  }

  if (act === 'import-world') {
    if (busy) return;
    const before = Servers.list().find(x => x.id === id);
    if (!before || !before.canRestore || before.status !== 'offline' || !(before.latestWorldVersion === null || Number.isSafeInteger(before.latestWorldVersion))) return;
    // Outside #view: automatic refresh must not replace the input during file selection.
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = '.zip,application/zip';
    picker.hidden = true;
    document.body.append(picker);
    picker.addEventListener('cancel', () => picker.remove(), {once: true});
    picker.addEventListener('change', () => {
      const file = picker.files?.[0];
      picker.remove();
      if (!file || busy || !user) return;
      if (!/\.zip$/i.test(file.name) || file.size < 1 || file.size > 32 * 1024 * 1024) return showError('Wybierz niepusty plik ZIP do 32 MiB.');
      const s = Servers.list().find(x => x.id === id);
      if (!s || !s.canRestore || s.status !== 'offline' || s.latestWorldVersion !== before.latestWorldVersion) return showError('Stan serwera zmienił się. Wybierz plik ponownie.');
      if (!confirm(`Zaimportować ${file.name} do serwera ${s.name}? Powstanie nowa wersja świata. Dotychczasowe kopie pozostaną zachowane.`)) return;
      return run('Importowanie i sprawdzanie archiwum ZIP…', async () => {
        try { await Api.importWorld(id, s.latestWorldVersion, crypto.randomUUID(), file); }
        catch (e) {
          await Servers.refresh().catch(() => {});
          throw new Error(`${e.message} Sprawdź aktualną wersję przed ponowieniem.`);
        }
        try { await Servers.refresh(); }
        catch { throw new Error('Import zatwierdzony. Odśwież stronę, aby zobaczyć nową wersję.'); }
      });
    }, {once: true});
    try { picker.click(); } catch { picker.remove(); showError('Nie udało się otworzyć wyboru pliku.'); }
    return;
  }
  if (act === 'restore-world') {
    if (busy) return;
    const s = Servers.list().find(x => x.id === id);
    const version = Number(b.dataset.version);
    if (!s || !s.canRestore || s.status !== 'offline' || !Number.isSafeInteger(s.latestWorldVersion) || !(s.backups || []).some(x => x.version === version) || version >= s.latestWorldVersion) return;
    if (!confirm(`Przywrócić wersję #${version} serwera ${s.name}? Powstanie nowa kopia, a wersja #${s.latestWorldVersion} pozostanie w historii.`)) return;
    return run('Przywracanie świata…', async () => {
      try { await Api.restoreWorld(id, version, s.latestWorldVersion, crypto.randomUUID()); }
      catch (e) {
        await Servers.refresh().catch(() => {});
        throw new Error(`${e.message} Sprawdź aktualną wersję przed ponowieniem.`);
      }
      try { await Servers.refresh(); }
      catch { throw new Error('Przywrócenie zatwierdzone. Odśwież stronę, aby zobaczyć nową wersję.'); }
    });
  }
  if (act === 'start' || act === 'stop') {
    return run(act === 'start' ? 'Wysyłanie polecenia uruchomienia…' : 'Wysyłanie polecenia zatrzymania…', async () => {
      await Servers[act](id, b.dataset.agent);
      await Servers.refresh();
    });
  }
});

addEventListener('hashchange', () => {
  showError();
  last = '';
  render();
});

setInterval(async () => {
  if (!user || busy) return;

  try {
    await Servers.refresh();
    render();
  } catch (e) {
    showError(e.message);
  }
}, 5000);

setInterval(async () => {
  if (!user || busy) return;

  try {
    await Api.me();
  } catch (e) {
    if (e.status === 401) {
      user = null;
      showError(e.message);
      last = '';
      render();
    }
  }
}, 60000);

Api.hasToken() ? restore() : render();
