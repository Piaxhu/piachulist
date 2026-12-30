// Prawdziwe uwierzytelnianie przez Cloudflare Worker.
const Api = (() => {
  const KEY = 'craftcontrol-token';
  const clear = () => sessionStorage.removeItem(KEY);
  async function call(path, method = 'GET', body) {
    const token = sessionStorage.getItem(KEY);
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    let res;
    try {
      res = await fetch(CONFIG.apiUrl + path, {
        method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new Error('Brak połączenia z API (sieć lub CORS). Spróbuj ponownie.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(data.error || data.message ||
        (res.status === 401 ? 'Błędny login lub hasło albo sesja wygasła.' : 'Błąd API (' + res.status + ')'));
      error.status = res.status;
      if (res.status === 401) clear();
      throw error;
    }
    return data;
  }
  const toUser = data => {
    const u = data.user || data;
    const name = u.displayName || u.display_name || u.username || u.name;
    if (!name) throw new Error('API nie zwróciło nazwy użytkownika.');
    return { id: String(u.id ?? u.username ?? name), name };
  };
  return {
    hasToken: () => !!sessionStorage.getItem(KEY),
    me: async () => toUser(await call('/api/me')),
    async login(username, password) {
      clear();
      const data = await call('/api/login', 'POST', { username, password });
      if (!data.token) throw new Error('API nie zwróciło tokenu.');
      sessionStorage.setItem(KEY, data.token);
      return toUser(data);
    },
    async logout() {
      try { await call('/api/logout', 'POST'); }
      finally { clear(); }
    },
  };
})();
