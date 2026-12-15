const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron')
const path = require('node:path')
const fs = require('node:fs/promises')
const fss = require('node:fs')
const os = require('node:os')
const { inVault } = require('./paths.cjs')

// Same file the Tauri build used (~/.config/second-brain/config.json), so the chosen vault carries over.
const configFile = () => path.join(app.getPath('userData'), 'config.json')
const readConfig = () => {
  try { return JSON.parse(fss.readFileSync(configFile(), 'utf8')) } catch { return {} }
}

const saveConfig = async (patch) => {
  await fs.mkdir(path.dirname(configFile()), { recursive: true })
  await fs.writeFile(configFile(), JSON.stringify({ ...readConfig(), ...patch }, null, 2))
}

async function defaultVault() {
  const cfg = readConfig()
  if (cfg.vault && fss.existsSync(cfg.vault)) return cfg.vault
  const guess = path.join(os.homedir(), 'obsidian')
  if (!app.isPackaged && fss.existsSync(guess)) return guess // dev convenience; downloads always start with the sample
  const vault = await copySampleVault()
  await saveConfig({ vault })
  return vault
}

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** First run: copies the bundled sample notes to Documents; {{date+N}} becomes a real date N days from today. */
async function copySampleVault() {
  const src = app.isPackaged ? path.join(process.resourcesPath, 'sample-vault') : path.join(__dirname, '..', 'sample-vault')
  const dst = path.join(app.getPath('documents'), 'Second Brain Sample Vault')
  if (fss.existsSync(dst)) return dst
  const copy = async (from, to) => {
    await fs.mkdir(to, { recursive: true })
    for (const e of await fs.readdir(from, { withFileTypes: true })) {
      const [a, b] = [path.join(from, e.name), path.join(to, e.name)]
      if (e.isDirectory()) await copy(a, b)
      else await fs.writeFile(b, (await fs.readFile(a, 'utf8')).replace(/\{\{date([+-]\d+)\}\}/g, (_, n) => ymd(new Date(Date.now() + +n * 864e5))))
    }
  }
  await copy(src, dst)
  return dst
}

const SKIP = new Set(['.obsidian', '.git', '.trash', 'node_modules'])
const skipped = (rel) => rel.split(/[\\/]/).some((part) => SKIP.has(part))

async function walk(root, dir = root, out = []) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue
    const full = path.join(dir, e.name)
    if (e.isDirectory()) await walk(root, full, out)
    else if (e.isFile() && e.name.toLowerCase().endsWith('.md')) {
      const [st, content] = await Promise.all([fs.stat(full), fs.readFile(full, 'utf8')])
      out.push({
        path: path.relative(root, full).split(path.sep).join('/'),
        content,
        mtime: st.mtimeMs,
        ctime: st.birthtimeMs || st.mtimeMs,
      })
    }
  }
  return out
}

let vault = null
let watcher = null
let win = null

/** Tells the window which .md files changed on disk (Claude, Obsidian, anyone). */
function watch() {
  watcher?.close()
  watcher = null
  if (!vault) return
  try {
    watcher = fss.watch(vault, { recursive: true }, (_event, file) => {
      if (!file || skipped(file) || !file.toLowerCase().endsWith('.md')) return
      win?.webContents.send('vault-changed', [file.split(path.sep).join('/')])
    })
  } catch (e) {
    console.error('watcher failed:', e)
  }
}

const requireVault = () => {
  if (!vault) throw new Error('No vault open')
  return vault
}

ipcMain.handle('vault:info', () => ({ vault, user: os.userInfo().username }))
ipcMain.handle('vault:read', async () => (vault ? walk(vault) : []))
ipcMain.handle('vault:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Choose your Markdown vault' })
  if (r.canceled || !r.filePaths[0]) return vault
  vault = r.filePaths[0]
  await saveConfig({ vault })
  watch()
  return vault
})
ipcMain.handle('vault:write', async (_e, rel, content) => {
  const full = inVault(requireVault(), rel)
  await fs.mkdir(path.dirname(full), { recursive: true })
  await fs.writeFile(full, content, 'utf8')
})
ipcMain.handle('vault:create', async (_e, rel, content) => {
  const full = inVault(requireVault(), rel)
  await fs.mkdir(path.dirname(full), { recursive: true })
  await fs.writeFile(full, content, { encoding: 'utf8', flag: 'wx' }) // never overwrite
})
ipcMain.handle('vault:rename', async (_e, from, to) => {
  const v = requireVault()
  const [src, dst] = [inVault(v, from), inVault(v, to)]
  // Case-only renames point at the same file on case-insensitive disks; anything else must not exist yet.
  if (fss.existsSync(dst) && from.toLowerCase() !== to.toLowerCase()) throw new Error(`${to} already exists`)
  await fs.mkdir(path.dirname(dst), { recursive: true })
  await fs.rename(src, dst)
})

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    title: 'Second Brain',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: true, // no rendering while minimised or hidden
    },
  })
  // Web links inside notes open in the system browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.on('closed', () => (win = null))

  if (process.env.ELECTRON_DEV) {
    const load = () => win.loadURL('http://localhost:5173').catch(() => setTimeout(load, 400))
    load()
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }
}

app.whenReady().then(async () => {
  vault = await defaultVault().catch((e) => (console.error('no vault:', e), null))
  watch()
  createWindow()
})
app.on('window-all-closed', () => app.quit())

