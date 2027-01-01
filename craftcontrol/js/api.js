
const Api = (() => {
  const KEY = 'craftcontrol-token';
  let features = {};

  const clear = () => sessionStorage.removeItem(KEY);

  async function call(path, method = 'GET', body, timeout = 10000, raw = false) {
    const token = sessionStorage.getItem(KEY);
    const headers = {};

    if (body) headers['Content-Type'] = raw ? (typeof raw === 'string' ? raw : 'application/zip') : 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;

    let res;

    try {
      res = await fetch(CONFIG.apiUrl + path, {
        method,
        headers,
        body: body ? (raw ? body : JSON.stringify(body)) : undefined,
        signal: AbortSignal.timeout(timeout),
      });
    } catch {
      throw new Error('Brak połączenia z API. Sprawdź sieć i spróbuj ponownie.');
    }

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const error = new Error(
        data.error || data.message ||
        (res.status === 401
          ? 'Sesja wygasła lub dane logowania są nieprawidłowe.'
          : 'Błąd API (' + res.status + ')')
      );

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

    return {
      id: String(u.id ?? u.username ?? name),
      name
    };
  };

  return {
    hasToken: () => !!sessionStorage.getItem(KEY),

    me: async () => toUser(await call('/api/me')),

    features: () => features,
    servers: async () => {
      const data = await call('/api/servers');
      features = data.features || {};
      return data.servers || [];
    },

    createServer: (name, minecraftVersion, shareFromServerId, shareWithUsername) => call('/api/servers', 'POST', {name, minecraftVersion, shareFromServerId, shareWithUsername}),

    deleteServer: (serverId, expectedName, confirmName, confirmId) => call('/api/servers/delete', 'POST', {serverId, expectedName, confirmName, confirmId}, 120000),

    manageServer: (serverId, action, expectedName, name) => call('/api/servers/manage', 'POST', {serverId, action, expectedName, name}),

    command: async (agentId, command, serverId) => {
      return call('/api/agent/commands', 'POST', {
        agentId,
        command,
        serverId
      });
    },

    restoreWorld: (serverId, version, expectedLatest, requestId) =>
      call('/api/world/restore', 'POST', {serverId, version, expectedLatest, requestId}, 120000),

    largeStatus: serverId => call('/api/world/large-import/status?' + new URLSearchParams({serverId})),
    largeStart: body => call('/api/world/large-import/start','POST',body,120000),
    largePart: (importId,partNumber,sha256,blob) => call('/api/world/large-import/part?'+new URLSearchParams({importId,partNumber,sha256}),'POST',blob,300000,'application/octet-stream'),
    largeStep: (action,importId,partNumber) => call('/api/world/large-import/'+action+'?'+new URLSearchParams({importId,...(partNumber===undefined?{}:{partNumber})}),'POST',{},120000),
    importWorld: (serverId, expectedLatest, requestId, file) => {
      const query = new URLSearchParams({serverId, expectedLatest: expectedLatest === null ? 'none' : String(expectedLatest), requestId});
      return call('/api/world/import?' + query, 'POST', file, 180000, true);
    },

    async login(username, password) {
      clear();

      const data = await call('/api/login', 'POST', {
        username,
        password
      });

      if (!data.token) throw new Error('API nie zwróciło tokenu.');

      sessionStorage.setItem(KEY, data.token);
      return toUser(data);
    },

    async logout() {
      try {
        await call('/api/logout', 'POST', {});
      } finally {
        clear();
      }
    },
  };
})();