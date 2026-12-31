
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
  const mine = s.host?.id === user.id;

  const button = s.status === 'offline' || s.status === 'error'
  ? ((s.availableAgents || []).length ? s.availableAgents.map(a => `<button class="go" data-act="start" data-id="${esc(s.id)}" data-agent="${esc(a.id)}">Uruchom na ${esc(a.name)}</button>`).join(' ') : '<button class="go" disabled>Brak dostępnego agenta</button>')
  : `<button class="stop" data-act="stop" data-id="${esc(s.id)}" ${s.status === 'online' ? '' : 'disabled'}>Zatrzymaj serwer</button>`;
  
  return `<article class="tile">
    <div class="head">
      <h2>${esc(s.name)}</h2>
      <span class="status ${esc(s.status)}">${LABEL[s.status] || 'Nieznany stan'}</span>
    </div>
    <dl>
      <dt>Wersja</dt><dd>${esc(s.version)}</dd>
      <dt>Host</dt><dd>${s.host ? esc(s.host.name) : 'nikt'}</dd>
      <dt>Ostatni zapis</dt><dd>${date(s.lastSave)}</dd>
      ${detail ? `<dt>ID serwera</dt><dd>${esc(s.id)}</dd>` : ''}
    </dl>
    <div class="actions">
      ${button}
      ${detail ? '' : `<a href="#/server/${encodeURIComponent(s.id)}">Szczegóły i kopie</a>`}
    </div>
  </article>`;
}

function render() {
  let bar = '<a class="logo" href="#/">CraftControl</a>';
  let html;

  if (busy) {
    html = `<p class="panel" role="status">${esc(busy)}</p>`;
  } else if (!user && Api.hasToken()) {
    html = `<div class="panel"><p>Nie udało się sprawdzić sesji.</p><button data-act="retry">Spróbuj ponownie</button></div>`;
  } else if (!user) {
    html = `<section class="panel login"><h1>Zaloguj się</h1>
      <form id="login">
        <label>Nazwa użytkownika<input name="username" autocomplete="username" required></label>
        <label>Hasło<input name="password" type="password" autocomplete="current-password" required></label>
        <button class="go">Zaloguj się</button>
      </form>
    </section>`;
  } else {
    bar += `<nav><a href="#/">Serwery</a></nav>
      <div class="user"><span>${esc(user.name)}</span><button data-act="logout">Wyloguj</button></div>`;

    const servers = Servers.list();
    const route = location.hash.slice(2);

    if (route.startsWith('server/')) {
      const id = decodeURIComponent(route.slice(7));
      const s = servers.find(x => x.id === id);

      html = s
        ? card(s, true) + `<section class="panel">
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
      html = `<h1>Twoje serwery</h1>
        <p><button data-act="create-server" class="go">Dodaj serwer</button></p>
        <div class="grid">${servers.map(s => card(s)).join('')}</div>`;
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
  if (act === 'create-server') {
    if (busy || !user) return;
    const name = prompt('Nazwa nowego serwera (maks. 64 znaki):');
    if (!name || !name.trim()) return;
    const version = prompt('Wersja Minecraft Java Edition (musi odpowiadać lokalnemu serwer.jar):');
    if (!version || !version.trim()) return;
    const owned = Servers.list().filter(s => s.canRestore);
    let source = null;
    if (owned.length && confirm('Czy udostępnić nowy serwer współwłaścicielom jednego z istniejących serwerów?')) {
      const choice = prompt('Wybierz numer serwera:\n' + owned.map((s,i) => `${i+1}. ${s.name}`).join('\n'));
      if (choice === null) return;
      const i = Number(choice)-1;
      if (!Number.isSafeInteger(i) || i<0 || i>=owned.length) return showError('Nieprawidłowy wybór.');
      source = owned[i].id;
    }
    if (name.trim().length>64 || version.trim().length>64) return showError('Nazwa i wersja: maksymalnie 64 znaki.');
    return run('Tworzenie serwera…', async () => {
      const result = await Api.createServer(name.trim(), version.trim(), source);
      await Servers.refresh();
      location.hash = '#/server/' + encodeURIComponent(result.server.id);
    });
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
    last = '';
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
