// Offline desktop host. The renderer uses the same origin and save lifecycle
// as the GTK app. No server, preload or Node access from the game is needed.
const { app, BrowserWindow, dialog, Menu, protocol, screen } = require('electron');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const TITLE = 'Aethelgard Crawler';
const HOME = 'aethelgard://game/index.html';
const APP_ID = 'io.github.aethelgard.Crawler';
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wav': 'audio/wav',
};

async function resource(request) {
  try {
    const url = new URL(request.url);
    const name = decodeURIComponent(url.pathname.slice(1));
    const type = mime[path.extname(name)];
    if (url.host !== 'game' || !type || !/^(index\.html|(?:src|data|assets)\/[\w./-]+)$/.test(name)
        || name.split('/').includes('..')) return new Response(null, { status: 403 });
    const body = await readFile(path.join(app.getAppPath(), name));
    return new Response(body, { headers: {
      'Content-Type': type,
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
    } });
  } catch {
    // The optional classic manifest is absent from the Windows distribution.
    return new Response(null, { status: 404 });
  }
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    title: TITLE, backgroundColor: '#050815',
    width: Math.min(1600, Math.floor(width * 0.92)), height: Math.min(1000, Math.floor(height * 0.94)),
    icon: path.join(app.getAppPath(), 'assets/art/helmet.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const view = win.webContents;
  view.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.on('will-navigate', e => e.preventDefault());
  view.session.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
  view.on('before-input-event', (event, key) => {
    if (key.type !== 'keyDown') return;
    if (key.key === 'F11' || (key.alt && key.key === 'Enter')) {
      event.preventDefault();
      if (!key.isAutoRepeat) win.setFullScreen(!win.isFullScreen());
    } else if (key.control && key.code === 'KeyQ') {
      event.preventDefault();
      win.close();
    }
  });

  let closing = false;
  win.on('close', async event => {
    event.preventDefault();
    if (closing) return;
    closing = true;
    const saved = await view.executeJavaScript('window.__aethelgard?.saveOnClose() ?? true').catch(() => false);
    if (!saved) {
      const answer = await dialog.showMessageBox(win, {
        type: 'warning', buttons: ['Keep playing', 'Quit'], cancelId: 0,
        message: 'Could not save your party. Quit anyway?',
      });
      if (answer.response === 0) { closing = false; return; }
    }
    view.session.flushStorageData();
    win.destroy();
  });
  win.loadURL(HOME);
  return win;
}

app.setName(TITLE);
app.setAppUserModelId(APP_ID);
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  protocol.registerSchemesAsPrivileged([{
    scheme: 'aethelgard', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  }]);
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('aethelgard', resource);
    const game = createWindow();
    app.on('second-instance', () => {
      if (game.isMinimized()) game.restore();
      game.show();
      game.focus();
    });
  });
  app.on('window-all-closed', () => app.quit());
}
