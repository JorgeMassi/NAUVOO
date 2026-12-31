const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
let httpServer = null;

async function startLocalServer() {
  process.env.NAUVOO_DATA_DIR = app.getPath('userData');
  const serverModuleUrl = pathToFileURL(path.join(__dirname, '..', 'server.mjs')).href;
  const { createServer } = await import(serverModuleUrl);
  const rootDir = path.join(__dirname, '..');
  const server = createServer(rootDir);

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  return { server, port: address.port };
}

async function createWindow() {
  const { server, port } = await startLocalServer();
  httpServer = server;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    title: 'NAUVOO — Hub Central de Projetos',
    autoHideMenuBar: true,
    backgroundColor: '#0b0d11',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`http://127.0.0.1:${port}/api/download`)) {
      return { action: 'allow' };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}/`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (httpServer) {
    httpServer.closeAllConnections?.();
    httpServer.close();
    httpServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
