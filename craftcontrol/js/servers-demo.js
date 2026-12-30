// Symulacja serwerów do czasu dodania endpointów i Agenta.
const Servers = (() => {
  const KEY = 'craftcontrol-servers-demo-v2', DELAY = 4000;
  const ago = h => new Date(Date.now() - h * 3600e3).toISOString();
  const seed = () => [['wspolny', 'Nasz świat'], ['test', 'Świat testowy']].map(([id, name], i) => ({
    id, name, version: '1.21.1', status: 'offline', host: null, since: null, lastSave: ago(5 + i * 40),
    backups: [5, 29, 53].map(h => ({ createdAt: ago(h + i * 40), sizeMB: 240 })),
  }));
  const save = list => localStorage.setItem(KEY, JSON.stringify(list));
  function list() {
    let data;
    try { data = JSON.parse(localStorage.getItem(KEY)); } catch {}
    data = data || seed();
    for (const s of data) {
      if (!s.since || Date.now() - s.since < DELAY) continue;
      if (s.status === 'starting') s.status = 'online';
      else {
        Object.assign(s, { status: 'offline', host: null, lastSave: new Date().toISOString() });
        s.backups = [{ createdAt: s.lastSave, sizeMB: 240 }, ...s.backups].slice(0, 3);
      }
      s.since = null;
    }
    save(data);
    return data;
  }
  function change(id, from, to, user) {
    const data = list(), s = data.find(x => x.id === id);
    if (!s || s.status !== from) throw new Error('Stan serwera się zmienił.');
    if (from === 'online' && s.host.id !== user.id) throw new Error('Tylko host może zatrzymać serwer.');
    Object.assign(s, { status: to, host: user, since: Date.now() });
    save(data);
  }
  return {
    list,
    start: (id, user) => change(id, 'offline', 'starting', user),
    stop: (id, user) => change(id, 'online', 'stopping', user),
  };
})();
