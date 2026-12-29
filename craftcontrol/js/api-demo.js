// Symulacja w przeglądarce. To NIE jest logowanie ani zabezpieczenie.
const DemoApi = (() => {
  const KEY = 'craftcontrol-demo-v1', USER = 'craftcontrol-demo-user';
  const users = [{ id: 'ja', name: 'Ja (macOS)' }, { id: 'brat', name: 'Brat (Windows)' }];
  const DELAY = 4000;
  const ago = h => new Date(Date.now() - h * 3600e3).toISOString();
  const seed = () => [['wspolny', 'Nasz świat'], ['test', 'Świat testowy']].map(([id, name], i) => ({
    id, name, version: '1.21.1', status: 'offline', host: null, lastSave: ago(5 + i * 40), since: null,
    backups: [5, 29, 53].map((h, n) => ({ id: id + n, createdAt: ago(h + i * 40), sizeMB: 240 - n * 6 })),
  }));
  function load() {
    let list;
    try { list = JSON.parse(localStorage.getItem(KEY)); } catch {}
    list = list || seed();
    // Zakończ symulowane operacje, których czas minął.
    for (const s of list) {
      if (!s.since || Date.now() - s.since < DELAY) continue;
      if (s.status === 'starting') s.status = 'online';
      else if (s.status === 'stopping') {
        s.status = 'offline'; s.host = null; s.lastSave = new Date().toISOString();
        s.backups = [{ id: s.id + Date.now(), createdAt: s.lastSave, sizeMB: 240 }, ...s.backups].slice(0, 3);
      }
      s.since = null;
    }
    save(list);
    return list;
  }
  const save = list => localStorage.setItem(KEY, JSON.stringify(list));
  // sessionStorage: dwie karty = dwóch różnych użytkowników (dobre do testów).
  const getSession = async () => users.find(u => u.id === sessionStorage.getItem(USER)) || null;
  async function change(id, from, to) {
    const me = await getSession(), list = load(), s = list.find(x => x.id === id);
    if (!me || !s || s.status !== from) throw new Error('Stan serwera się zmienił. Spróbuj ponownie.');
    if (from === 'online' && s.host.id !== me.id) throw new Error('Tylko host może zatrzymać serwer.');
    Object.assign(s, { status: to, host: me, since: Date.now() });
    save(list);
  }
  return {
    users, getSession,
    login: async ({ userId }) => sessionStorage.setItem(USER, userId),
    logout: async () => sessionStorage.removeItem(USER),
    listServers: async () => load(),
    startServer: id => change(id, 'offline', 'starting'),
    stopServer: id => change(id, 'online', 'stopping'),
  };
})();
