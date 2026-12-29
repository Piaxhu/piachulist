// Kontrakt przyszłego Cloudflare Worker API (opis w README.md).
const HttpApi = (() => {
  const TOKEN = 'craftcontrol-token';
  async function call(path, method = 'GET', body) {
    const token = sessionStorage.getItem(TOKEN);
    const res = await fetch(CONFIG.apiUrl + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: body && JSON.stringify(body),
    });
    if (res.status === 401) sessionStorage.removeItem(TOKEN);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Błąd API (' + res.status + ')');
    return data;
  }
  return {
    async getSession() {
      if (!sessionStorage.getItem(TOKEN)) return null;
      return (await call('/me')).user;
    },
    async login(credentials) {
      sessionStorage.setItem(TOKEN, (await call('/login', 'POST', credentials)).token);
    },
    async logout() {
      try { await call('/logout', 'POST'); } finally { sessionStorage.removeItem(TOKEN); }
    },
    listServers: async () => (await call('/servers')).servers,
    startServer: id => call(`/servers/${encodeURIComponent(id)}/start`, 'POST'),
    stopServer: id => call(`/servers/${encodeURIComponent(id)}/stop`, 'POST'),
  };
})();
