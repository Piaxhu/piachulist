
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const date = v => {
  if (!v) return 'brak';
  // SQLite CURRENT_TIMESTAMP is UTC, but has no zone suffix.
  const utc = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(v) ? v.replace(' ', 'T') + 'Z' : v;
  const parsed = new Date(utc);
  return Number.isNaN(parsed.getTime()) ? 'brak' : parsed.toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Warsaw' });
};

const LABEL = {
  offline: 'Wyłączony',
  starting: 'Uruchamianie',
  online: 'Działa',
  stopping: 'Zapisywanie',
  error: 'Błąd',
  archived: 'Zarchiwizowany',
  deleting: 'Usuwanie w toku'
};

let user = null;
let busy = '';
let last = '';
let manageTarget = null;
let deleteTarget = null;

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

      html = ['archived','deleting'].includes(s?.status)
        ? `<a class="back" href="#/">‹ Wszystkie światy</a><section class="panel"><h2>${esc(s.name)}</h2><p> ${s.status==='deleting'?'Usuwanie rozpoczęte. Nie można już przywrócić serwera.':'Serwer zarchiwizowany. Świat i jego kopie pozostają zachowane.'}</p>${s.canManage && s.status==='archived' ? `<button data-act="unarchive" data-id="${esc(s.id)}" class="go">Przywróć serwer</button>` : ''} ${s.canDelete ? `<button data-act="delete-server" data-id="${esc(s.id)}" class="stop">${s.status==='deleting'?'Dokończ usuwanie':'Usuń trwale'}</button>` : ''}</section>`
        : s
        ? `<a class="back" href="#/">‹ Wszystkie światy</a>` + card(s, true) + (s.latestWorldVersion === null ? `<section class="panel setup"><h2>Przygotuj komputer hostujący</h2><p>Skopiuj ID serwera, przygotuj osobny folder z właściwą wersją Minecraft i dopisz ID do lokalnej konfiguracji agenta. Nie kopiuj dotychczasowego świata.</p><code class="server-id">${esc(s.id)}</code><p><button data-act="help">Instrukcja konfiguracji</button></p></section>` : '') + `<section class="panel">
            <h2>Kopie zapasowe (3 ostatnie)</h2>${Number.isFinite(s.totalBackupBytes) ? `<p>Wszystkie zatwierdzone kopie: ${esc(s.totalBackupCount)} · ${esc((s.totalBackupBytes/1000000).toFixed(2))} MB</p>` : ''}
            <p>Przywrócenie tworzy nową wersję. Dotychczasowy zapis pozostaje w historii. ${Api.features().restoreReference ? "Przywrócenie nie tworzy drugiego pliku w magazynie." : "Limit archiwum: 32 MiB."}</p>
            <ul>${(s.backups || []).map(b => `<li>${Number.isSafeInteger(b.version) ? `#${esc(b.version)} — ` : ''}${date(b.createdAt)}, ${esc(b.sizeMB)} MB ${b.version === s.latestWorldVersion && Number.isSafeInteger(b.version) ? '<strong>(aktualna)</strong>' : s.canRestore && Number.isSafeInteger(b.version) && Number.isSafeInteger(s.latestWorldVersion) && b.version < s.latestWorldVersion ? `<button data-act="restore-world" data-id="${esc(s.id)}" data-version="${esc(b.version)}" ${s.status === 'offline' && !s.editLocked ? '' : 'disabled'}>Przywróć</button>` : ''}</li>`).join('')}</ul>
          </section>` + (s.canRestore ? `<section class="panel">
            <h2>Import świata Minecraft</h2>
            <p>Wybierz ZIP z jednym światem Java Edition (level.dat w folderze świata lub w głównym katalogu archiwum). ${Api.features().largeImport ? "Maks. 2 GiB (8 GiB po rozpakowaniu). W razie przerwania wybierz ponownie ten sam ZIP." : "Maks. 32 MiB."} Import utworzy nową wersję, nie usunie poprzednich kopii.</p>
            <button data-act="import-world" data-id="${esc(s.id)}" ${s.status === 'offline' && (!s.editLocked || s.importState) ? '' : 'disabled'}>${s.importState ? 'Wznów import — wybierz ten sam ZIP' : 'Wybierz ZIP i importuj'}</button>${s.importState ? `<p>Import oczekuje: ${esc(s.importState)}. Uruchomienie świata jest zablokowane.</p><button class="stop" data-act="cancel-import" data-id="${esc(s.id)}">Anuluj niedokończony import</button>`:''}
          </section>` : '') + (s.canManage ? `<section class="panel"><h2>Ustawienia serwera</h2><p>Zmiana nazwy nie zmienia ID ani katalogu świata.</p><div class="actions"><button data-act="rename" data-id="${esc(s.id)}">Zmień nazwę</button>${(s.id !== 'survival-main' || s.canArchiveLegacy) ? `<button data-act="archive" data-id="${esc(s.id)}" ${s.status === 'offline' && !s.editLocked ? '' : 'disabled'}>Usuń z listy (archiwizuj)</button>` : ''}</div></section>` : '')
        : '<p>Nie ma takiego serwera. <a href="#/">Wróć do listy</a></p>';
    } else {
      const active = servers.filter(s => !['archived','deleting'].includes(s.status));
      const archived = servers.filter(s => ['archived','deleting'].includes(s.status));
      html = `<section class="hero"><div class="hero-content"><span class="eyebrow">CRAFTCONTROL / JAVA EDITION</span><h1>Twoje światy.<br>Twoje zasady.</h1><p>Uruchamiaj Minecraft na wybranym komputerze. Światy zapisują się w chmurze po zatrzymaniu.</p><button data-act="create-server" class="go">+ Dodaj serwer</button></div><div class="hero-land" aria-hidden="true"><span class="sun"></span><span class="hill h1"></span><span class="hill h2"></span><span class="block-tree"></span></div></section>
        <div class="section-head"><div><span class="eyebrow">TWOJA BIBLIOTEKA</span><h2>Moje serwery</h2></div><span class="muted">${active.length} świat(y) · ${active.filter(s => s.status === 'online').length} online</span></div>
        <div class="grid">${active.map(s => card(s)).join('') || '<section class="panel">Nie masz jeszcze serwerów. Dodaj pierwszy świat.</section>'}</div>
        ${archived.length ? `<details class="panel"><summary>Archiwum serwerów (${archived.length})</summary><ul>${archived.map(s=>`<li><a href="#/server/${encodeURIComponent(s.id)}">${esc(s.name)}</a></li>`).join('')}</ul></details>` : ''}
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

function localCommand(id,windows){
  if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id))throw Error('Nieprawidłowe ID');
  return windows ? `python "$HOME\\CraftControl\\Agent\\craftcontrol-maintenance.py" detach ${id}` : `python3 "$HOME/CraftControl/Agent/craftcontrol-maintenance.py" detach ${id}`;
}
function showLocalCommands(id){
  $('#delete-mac').value=localCommand(id,false);$('#delete-win').value=localCommand(id,true);
}
document.addEventListener('submit', e => {
  if(e.target.id==='delete-form'){
    e.preventDefault();if(busy||!user||!deleteTarget)return;
    const t=deleteTarget;const f=new FormData(e.target);const name=String(f.get('confirmName')||'');const id=String(f.get('confirmId')||'');
    if(name!==t.name||id!==t.id){$('#delete-result').textContent='Wpisz dokładną nazwę i ID.';return;}
    const s=Servers.list().find(x=>x.id===t.id);if(!s||!s.canDelete||s.name!==t.name){$('#delete-result').textContent='Stan serwera zmienił się. Odśwież panel.';return;}
    $('#delete-submit').disabled=true;
    return run('Usuwanie serwera…',async()=>{
      try{const res=await Api.deleteServer(id,name,name,id);if(res.status==='deleted'){deleteTarget=null;$('#delete-result').textContent='Usunięto dane w chmurze. Teraz wykonaj instrukcję lokalną na obu komputerach.';$('#delete-submit').hidden=true;location.hash='#/';}else if(res.status==='pending'){$('#delete-result').textContent='Część kopii usunięto. Kliknij ponownie, aby dokończyć.';}else{throw Error('Niepotwierdzony wynik usuwania');}await Servers.refresh();}
      catch(err){$('#delete-result').textContent='Nie potwierdzono zakończenia. Odśwież listę i sprawdź stan. '+err.message;throw err;}
      finally{$('#delete-submit').disabled=false;}
    });
  }
  if (e.target.id === 'manage-form') {
    e.preventDefault();
    if (busy || !user || !manageTarget) return;
    const target = manageTarget;
    const s = Servers.list().find(x=>x.id===target.id);
    if (!s || !s.canManage || s.name!==target.expectedName || (target.action==='archive' && s.status!=='offline') || (target.action==='unarchive' && s.status!=='archived')) { $('#manage-error').textContent='Stan serwera zmienił się. Zamknij okno i spróbuj ponownie.';return; }
    const name=String(new FormData(e.target).get('name')||'').trim();
    if (target.action==='rename' && (!name||name.length>64)){ $('#manage-error').textContent='Podaj od 1 do 64 znaków.';return; }
    $('#manage-dialog').close();manageTarget=null;
    return run('Zapisywanie ustawień…', async()=>{await Api.manageServer(s.id,target.action,target.expectedName,target.action==='rename'?name:undefined);await Servers.refresh();if(target.action==='archive')location.hash='#/';});
  }
  if (e.target.id === 'create-form') {
    e.preventDefault();
    if (busy || !user) return;
    const f = new FormData(e.target);
    const name = String(f.get('name') || '').trim(), version = String(f.get('version') || '').trim(), source = String(f.get('source') || '') || null;
    const invite=String(f.get('invite')||'').trim()||null;
    if(invite && (source || !Api.features().directInvite || invite.length>64)){ $('#create-error').textContent='Wybierz tylko jedno źródło dostępu lub podaj nazwę konta.';return; }
    if (!name || !version || name.length > 64 || version.length > 64) { $('#create-error').textContent = 'Wpisz nazwę i wersję (1–64 znaki).'; return; }
    if (source && !Servers.list().some(s => s.canRestore && s.id === source)) { $('#create-error').textContent = 'Nie można udostępnić na podstawie tego serwera.'; return; }
    $('#create-dialog').close();
    return run('Tworzenie serwera…', async () => {
      const result = await Api.createServer(name, version, source, invite);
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
  if (act==='delete-server') {
    if(busy||!user)return;const s=Servers.list().find(x=>x.id===id);
    if(!s||!s.canDelete||!['archived','deleting'].includes(s.status))return;
    deleteTarget={id:s.id,name:s.name};$('#delete-form').reset();$('#delete-server-name').textContent=s.name;$('#delete-server-id').textContent=s.id;$('#delete-result').textContent='';$('#delete-submit').hidden=false;$('#delete-submit').disabled=false;showLocalCommands(s.id);$('#delete-dialog').showModal();return;
  }
  if (act==='copy-local-command') {
    const field=b.dataset.platform==='win'?$('#delete-win'):$('#delete-mac');
    field.focus();field.select();if(navigator.clipboard?.writeText)navigator.clipboard.writeText(field.value).catch(()=>{});return;
  }
  if (['rename','archive','unarchive'].includes(act)) {
    if (busy || !user) return;
    const s=Servers.list().find(x=>x.id===id);
    if (!s || !s.canManage || (act==='archive'&&((s.id==='survival-main'&&!s.canArchiveLegacy)||s.status!=='offline')) || (act==='unarchive'&&s.status!=='archived')) return;
    manageTarget={id:s.id,expectedName:s.name,action:act};
    const nameField=$('#manage-form input[name="name"]');
    nameField.value=act==='rename'?s.name:'';nameField.required=act==='rename';nameField.disabled=act!=='rename';$('#manage-name-label').hidden=act!=='rename';
    $('#manage-title').textContent=act==='rename'?'Zmień nazwę':act==='archive'?'Usuń z listy':'Przywróć serwer';
    $('#manage-description').textContent=act==='rename'?'Nazwa serwera zmieni się dla wszystkich współwłaścicieli.':act==='archive'?`Zarchiwizować ${s.name}? Serwer zniknie z aktywnej listy. Świat i kopie nie zostaną usunięte.`:`Przywrócić ${s.name} do aktywnej listy?`;
    $('#manage-error').textContent='';$('#manage-submit').textContent=act==='rename'?'Zapisz nazwę':act==='archive'?'Archiwizuj':'Przywróć';$('#manage-submit').className=act==='archive'?'stop':'go';$('#manage-dialog').showModal();return;
  }
  if (act === 'help') { $('#help-dialog').showModal(); return; }
  if (act === 'create-server') {
    if (busy || !user) return;
    const form = $('#create-form');
    form.reset();
    $('#invite-label').hidden = !Api.features().directInvite;
    $('#invite-name').disabled = !Api.features().directInvite;
    $('#create-error').textContent = '';
    $('#share-source').innerHTML = '<option value="">Tylko ja</option>' + Servers.list().filter(s => s.canRestore && s.status !== 'archived').map(s => `<option value="${esc(s.id)}">${s.canManage ? 'Wszyscy członkowie' : 'Współwłaściciele'}: ${esc(s.name)}</option>`).join('');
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

  if (act === 'cancel-import') {
    if(busy||!user||!confirm('Anulować wyłącznie niedokończony import? Zatwierdzone kopie pozostaną.'))return;
    return run('Anulowanie importu…',async()=>{const p=await Api.largeStatus(id);if(p.importId)await Api.largeStep('cancel',p.importId);await Servers.refresh();});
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
      const max=Api.features().largeImport?LargeWorlds.MAX:32*1024*1024;
      if (!/\.zip$/i.test(file.name) || file.size < 1 || file.size > max) return showError('Wybierz niepusty plik ZIP do '+(Api.features().largeImport?'2 GiB.':'32 MiB.'));
      const s = Servers.list().find(x => x.id === id);
      if (!s || !s.canRestore || s.status !== 'offline' || s.latestWorldVersion !== before.latestWorldVersion) return showError('Stan serwera zmienił się. Wybierz plik ponownie.');
      if (!confirm(`Zaimportować ${file.name} do serwera ${s.name}? Powstanie nowa wersja świata. Dotychczasowe kopie pozostaną zachowane.`)) return;
      return run('Importowanie i sprawdzanie archiwum ZIP…', async () => {
        try {
          if(Api.features().largeImport){
            const progress=(label,n,total)=>{busy=`${label}: ${Math.floor(100*n/total)}%`;render();};
            const prepared=await LargeWorlds.prepare(file,progress);
            let transfer=await Api.largeStart({serverId:id,expectedLatest:s.latestWorldVersion,requestId:crypto.randomUUID(),fileSize:prepared.zip.size,checksum:prepared.checksum});
            if(!transfer.importId||transfer.fileSize!==prepared.zip.size||transfer.checksum!==prepared.checksum||transfer.partSize!==LargeWorlds.PART||transfer.totalParts!==prepared.parts.length)throw Error('Niezgodne dane wznowienia.');
            const tid=transfer.importId;
            if(transfer.status==='uploading'){
              const sent=new Map(transfer.parts.map(p=>[p.number,p]));
              for(let i=0;i<prepared.parts.length;i++){
                const prior=sent.get(i+1);if(prior&&prior.checksum!==prepared.parts[i])throw Error('Niezgodna część wznowienia.');
                if(!prior)await Api.largePart(tid,i+1,prepared.parts[i],prepared.zip.slice(i*LargeWorlds.PART,(i+1)*LargeWorlds.PART));
                progress('Wysyłanie do R2',i+1,prepared.parts.length);
              }
            }
            if(['uploading','completing'].includes(transfer.status))transfer=await Api.largeStep('complete',tid);
            if(transfer.status==='verifying'){
              const verified=new Map(transfer.parts.map(p=>[p.number,p]));
              for(let i=0;i<prepared.parts.length;i++){
                const p=verified.get(i+1);if(!p||p.checksum!==prepared.parts[i])throw Error('Niezgodna część weryfikacji.');
                if(!p.verified)await Api.largeStep('verify',tid,i+1);
                progress('Weryfikacja w R2',i+1,prepared.parts.length);
              }
              transfer=await Api.largeStep('commit',tid);
            }
            if(transfer.status!=='committed')throw Error('Import nie jest zatwierdzony. Wybierz ponownie ten sam ZIP lub anuluj.');
          } else await Api.importWorld(id,s.latestWorldVersion,crypto.randomUUID(),file);
        }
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
