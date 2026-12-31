(() => {
  const key = 'craftcontrol-theme';
  const allowed = new Set(['green','red','yellow','blue','purple']);
  const get = () => { try { return localStorage.getItem(key); } catch { return null; } };
  const apply = (value, save = false) => {
    const theme = allowed.has(value) ? value : 'green';
    document.documentElement.dataset.theme = theme;
    for (const b of document.querySelectorAll('[data-theme-choice]')) b.setAttribute('aria-pressed',String(b.dataset.themeChoice === theme));
    if (save) { try { localStorage.setItem(key,theme); } catch {} }
  };
  apply(get());
  document.addEventListener('DOMContentLoaded', () => {
    apply(get());
    document.getElementById('theme-picker').addEventListener('click', e => {
      const button = e.target.closest('[data-theme-choice]');
      if (!button || !allowed.has(button.dataset.themeChoice)) return;
      apply(button.dataset.themeChoice,true);
      document.getElementById('theme-picker').open = false;
      document.querySelector('#theme-picker summary').focus();
    });
    window.addEventListener('storage', e => { if (e.key === key || e.key === null) apply(get()); });
  });
})();
