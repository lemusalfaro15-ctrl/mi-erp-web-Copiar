/* Súper La Ceiba · ERP · app de escritorio (Windows)
   - Abre el ERP desde un origen propio (erp://app), así los datos del equipo
     (localStorage e IndexedDB) son siempre los mismos, haya o no internet.
   - Con internet carga la versión publicada en Netlify (siempre la última) y la
     guarda; sin internet usa la última guardada o la copia incluida en la app.
   - Cámara para el escáner, descargas con «Guardar como», enlaces externos en el
     navegador y una sola ventana abierta a la vez. */
const { app, BrowserWindow, protocol, net, shell, session, Menu, dialog } = require('electron');
const path = require('path'), fs = require('fs');

const REMOTO = process.env.ERP_URL || 'https://erp-minisuper-la-esperanza.netlify.app/';
const ESPERA_MS = 6000;
const INCLUIDA = path.join(__dirname, 'app', 'index.html');
let win = null, fuente = '', ultimaCarga = null;
const NOMBRE = 'Súper La Ceiba';
/* Carpeta de datos fija (la de la primera versión), así al cambiar el nombre ningún equipo pierde sus datos ni su sesión de la nube */
app.setName('Super La Ceiba');
app.setPath('userData', path.join(app.getPath('appData'), 'ERP Minisuper La Esperanza'));

protocol.registerSchemesAsPrivileged([{ scheme: 'erp', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

const guardada = () => path.join(app.getPath('userData'), 'erp-ultima-version.html');
const sello = t => ((t || '').match(/<meta name="erp-build" content="([^"]+)"/) || [])[1] || '';
const valida = t => typeof t === 'string' && t.length > 100000 && /<html/i.test(t) && t.includes('ERP');

async function paginaERP() {
  if (!process.env.ERP_SIN_RED) {
    try {
      const r = await net.fetch(REMOTO, { signal: AbortSignal.timeout(ESPERA_MS), cache: 'no-store' });
      if (r.ok) { const t = await r.text(); if (valida(t)) { try { fs.writeFileSync(guardada(), t); } catch (e) { } fuente = 'en línea (Netlify)'; ultimaCarga = new Date(); return t; } }
    } catch (e) { /* sin internet o lento: se usa la copia */ }
  }
  /* sin internet: la copia más nueva entre la guardada y la incluida (por la fecha de compilación del ERP) */
  const inc = fs.readFileSync(INCLUIDA, 'utf8');
  let gua = null; try { const t = fs.readFileSync(guardada(), 'utf8'); if (valida(t)) gua = t; } catch (e) { }
  if (gua && sello(gua) > sello(inc)) { fuente = 'última versión guardada en este equipo (sin conexión)'; return gua; }
  fuente = 'copia incluida en la app (sin conexión)';
  return inc;
}

function permisos() {
  const ok = new Set(['media', 'clipboard-sanitized-write', 'clipboard-read', 'notifications', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((wc, p, cb) => cb(ok.has(p)));
  session.defaultSession.setPermissionCheckHandler((wc, p) => ok.has(p));
}

function menu() {
  const t = [
    { label: 'Archivo', submenu: [{ label: 'Recargar y buscar la última versión', accelerator: 'F5', click: () => win && win.reload() }, { type: 'separator' }, { role: 'quit', label: 'Salir' }] },
    { label: 'Ver', submenu: [{ role: 'resetZoom', label: 'Tamaño normal' }, { role: 'zoomIn', label: 'Acercar' }, { role: 'zoomOut', label: 'Alejar' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Pantalla completa' }] },
    { label: 'Ayuda', submenu: [
      { label: 'Abrir en el navegador', click: () => shell.openExternal(REMOTO) },
      { label: 'Acerca de', click: () => dialog.showMessageBox(win, { type: 'info', title: NOMBRE, message: NOMBRE + ' · ERP', detail: `App de escritorio ${app.getVersion()}\nVersión del ERP abierta: ${fuente}${ultimaCarga ? '\nDescargada: ' + ultimaCarga.toLocaleString('es-SV') : ''}\nDatos del equipo: ${app.getPath('userData')}` }) }
    ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}

function ventana() {
  win = new BrowserWindow({
    width: 1366, height: 860, minWidth: 360, minHeight: 560, show: false, backgroundColor: '#f4f6fa',
    title: NOMBRE, icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.on('page-title-updated', e => e.preventDefault());
  if (process.platform === 'win32') app.setAppUserModelId('sv.laesperanza.erp');
  const externo = url => { if (/^(https?:|mailto:|tel:|whatsapp:)/i.test(url)) shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url || url === 'about:blank' || url.startsWith('erp:') || url.startsWith('blob:')) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png') } };
    externo(url); return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('erp:')) { e.preventDefault(); externo(url); } });
  win.loadURL('erp://app/index.html');
}

app.whenReady().then(() => {
  protocol.handle('erp', async req => {
    const p = new URL(req.url).pathname;
    if (p === '/' || p === '/index.html') return new Response(await paginaERP(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    if (p === '/favicon.ico') return new Response(fs.readFileSync(path.join(__dirname, 'icon.png')), { headers: { 'content-type': 'image/png' } });
    return new Response('No encontrado', { status: 404 });
  });
  permisos(); menu(); ventana();
});
app.on('window-all-closed', () => app.quit());
