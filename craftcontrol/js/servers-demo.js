
const Servers = (() => {
  let cache = [];

  async function list() {
    cache = await Api.servers();
    return cache;
  }

  async function start(id) {
    const server = cache.find(s => s.id === id);

    if (!server) throw new Error('Nie znaleziono serwera.');
    if (server.status !== 'offline' && server.status !== 'error') {
      throw new Error('Serwer nie jest wyłączony.');
    }
    if (!server.agentId) {
      throw new Error('Nie znaleziono dostępnego agenta.');
    }

    await Api.command(server.agentId, 'start');
    await list();
  }

  async function stop(id) {
    const server = cache.find(s => s.id === id);

    if (!server) throw new Error('Nie znaleziono serwera.');
    if (server.status !== 'online') {
      throw new Error('Serwer nie jest uruchomiony.');
    }
    if (!server.agentId) {
      throw new Error('Nie znaleziono agenta hostującego serwer.');
    }

    await Api.command(server.agentId, 'stop');
    await list();
  }

  return { list, start, stop };
})();
