const isDemo = CONFIG.mode === 'demo';
const api = isDemo ? DemoApi : HttpApi;
const $ = s => document.querySelector(s);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const date = v => v ? new Date(v).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }) : 'brak';
const LABEL = { offline: 'Wyłączony', starting: 'Uruchamianie', online: 'Działa', stopping: 'Zapisywanie i zatrzymywanie' };
let last = '', run = 0;

function showError(msg = '') { $('#error').textContent = msg; $('#error').hidden = !msg; }

function card(s, me, detail) {
  const mine = s.host?.id === me.id;
  const button = s.status === 'offline'
    ? `<button class="go" data-act="start" data-id="${esc(s.id)}">Uruchom serwer</button>`
    : `<button class="stop" data-act="stop" data-id="${esc(s.id)}" ${s.status === 'online' && mine ? '' : 'disabled'}>Zatrzymaj serwer</button>`;
  return `<article class="box">
    <div class="row"><h2>${esc(s.name)}</h2><span class="status ${esc(s.status)}">${LABEL[s.status] || 'Nieznany'}${isDemo ? ' (symulacja)' : ''}</span></div>
    <dl><dt>Wersja</dt><dd>${esc(s.version)}</dd>
    <dt>Host</dt><dd>${s.host ? esc(s.host.name) : 'nikt'}</dd>
    <dt>Ostatni zapis</dt><dd>${date(s.lastSave)}</dd></dl>
    <div class="row">${button}${detail ? '' : `<a href="#/server/${encodeURIComponent(s.id)}">Szczegóły i kopie</a>`}</div>
  </article>`;
}

function loginView() {
  return `<section class="box"><h1>Zaloguj się</h1>` + (isDemo
    ? `<p>Wybierz profil testowy. To nie jest prawdziwe logowanie i niczego nie chroni.</p>
       <div class="row" style="justify-content:start">${DemoApi.users.map(u => `<button data-act="demo-login" data-id="${u.id}">${u.name}</button>`).join('')}</div>`
    : `<form id="login"><label>Nazwa użytkownika<input name="username" autocomplete="username" required></label>
       <label>Hasło<input name="password" type="password" autocomplete="current-password" required></label>
       <button class="go">Zaloguj się</button></form>`) + `</section>`;
}

async function render() {
  const current = ++run;
  try {
    const me = await api.getSession();
    const route = location.hash.slice(2);
    let bar = '<strong>CraftControl</strong>', html;
    if (!me) html = loginView();
    else {
      const servers = await api.listServers();
      bar += `<a href="#/">Serwery</a><span>${esc(me.name)}</span><button data-act="logout">Wyloguj</button>`;
      if (route.startsWith('server/')) {
        const s = servers.find(x => encodeURIComponent(x.id) === route.slice(7));
        html = s ? card(s, me, true) + `<section class="box"><h2>Kopie zapasowe (maks. 3)</h2>
          <ul>${s.backups.map(b => `<li>${date(b.createdAt)}, ${esc(b.sizeMB)} MB</li>`).join('') || '<li>Brak kopii</li>'}</ul></section>`
          : '<p>Nie ma takiego serwera. <a href="#/">Wróć do listy</a></p>';
      } else html = '<h1>Serwery</h1>' + (servers.map(s => card(s, me)).join('') || '<p>Brak serwerów.</p>');
    }
    if (current !== run) return; // nowsze odświeżenie ma pierwszeństwo
    // Przerysuj tylko po zmianie, żeby nie kasować formularza i fokusu.
    if (bar + html !== last) { last = bar + html; $('#bar').innerHTML = bar; $('#view').innerHTML = html; }
  } catch (e) { showError(e.message); }
}

async function act(fn) {
  showError();
  try { await fn(); } catch (e) { showError(e.message); }
  render();
}

document.addEventListener('click', e => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const { act: name, id } = b.dataset;
  b.disabled = true; last = '';
  act({ start: () => api.startServer(id), stop: () => api.stopServer(id),
        logout: () => api.logout(), 'demo-login': () => api.login({ userId: id }) }[name]);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  act(() => api.login(data));
});
addEventListener('hashchange', () => { showError(); render(); });
addEventListener('storage', render);
$('#demo').hidden = !isDemo;
setInterval(render, CONFIG.refreshMs[CONFIG.mode]);
render();
