import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { PcsApi, WindowMode } from '@shared/types'

const listen =
  <T>(channel: string) =>
  (cb: (payload: T) => void) => {
    const handler = (_e: unknown, payload: T) => cb(payload)
    ipcRenderer.on(channel, handler)
    return () => {
      ipcRenderer.removeListener(channel, handler)
    }
  }

const api: PcsApi = {
  getState: () => ipcRenderer.invoke('state:get'),
  saveGame: (draft) => ipcRenderer.invoke('game:save', draft),
  deleteGame: (id) => ipcRenderer.invoke('game:delete', id),
  uninstallInfo: (id) => ipcRenderer.invoke('game:uninstallInfo', id),
  uninstallGame: (id, opts) => ipcRenderer.invoke('game:uninstall', id, opts),
  setFavorite: (id, value) => ipcRenderer.invoke('game:favorite', id, value),
  shelfPatch: (changes) => ipcRenderer.invoke('game:shelf', changes),
  resetPlaytime: (id) => ipcRenderer.invoke('game:resetPlaytime', id),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  launch: (id, opts) => ipcRenderer.invoke('game:launch', id, opts),
  closeGame: () => ipcRenderer.invoke('game:close'),
  cancelLaunch: (id) => ipcRenderer.invoke('game:cancelLaunch', id),
  skipLaunchSync: (id) => ipcRenderer.invoke('game:skipSync', id),
  onLaunchStage: listen('launch-stage'),
  resumeGame: () => ipcRenderer.invoke('game:resume'),
  hideOverlay: () => ipcRenderer.invoke('overlay:home'),
  pickFile: (kind) => ipcRenderer.invoke('dialog:pick', kind),
  inspect: (platform, path) => ipcRenderer.invoke('game:inspect', platform, path),
  findGameExe: (dir) => ipcRenderer.invoke('game:findExe', dir),
  searchArt: (query, platform, serial, source) => ipcRenderer.invoke('art:search', query, platform, serial, source),
  scanPs2Folder: () => ipcRenderer.invoke('scan:ps2'),
  importRpcs3: () => ipcRenderer.invoke('scan:rpcs3'),
  openFolder: (path) => ipcRenderer.invoke('shell:openFolder', path),
  power: (action) => ipcRenderer.invoke('power', action),
  onState: listen('state'),
  onPad: listen('pad'),
  onOverlay: listen('overlay'),
  onSessionEnd: listen('session-end'),
  onToast: listen('toast'),
  onPadStatus: listen('pad-status'),
  onPadBlock: listen('pad-block'),
  padRumble: (fx) => ipcRenderer.send('pad:rumble', fx),
  // Текущее состояние спрашиваем при подписке: интерфейс — отдельный чанк и подписывается позже, чем окно загрузилось.
  // Без этого PlayOS, запущенный сразу в окне, оставался без рамки — событий о смене режима больше не было
  onWindowMode: (cb) => {
    let changed = false
    const off = listen<WindowMode>('window-mode')((m) => {
      changed = true
      cb(m)
    })
    void ipcRenderer.invoke('window:mode').then((m: WindowMode) => changed || cb(m))
    return off
  },
  windowControl: (action) => ipcRenderer.invoke('window:control', action),
  getPadStatus: () => ipcRenderer.invoke('pad:status'),
  emuState: () => ipcRenderer.invoke('emu:state'),
  saveState: (slot) => ipcRenderer.invoke('emu:save', slot),
  loadState: (slot) => ipcRenderer.invoke('emu:load', slot),
  overlayHome: () => ipcRenderer.invoke('overlay:home'),
  pcsx2Info: () => ipcRenderer.invoke('pcsx2:info'),
  enablePine: () => ipcRenderer.invoke('pcsx2:enablePine'),
  systemState: (withBrightness) => ipcRenderer.invoke('sys:state', withBrightness),
  setVolume: (v) => ipcRenderer.invoke('sys:volume', v),
  setMute: (m) => ipcRenderer.invoke('sys:mute', m),
  setAudioDevice: (id) => ipcRenderer.invoke('sys:device', id),
  setBrightness: (v) => ipcRenderer.invoke('sys:brightness', v),
  controllers: () => ipcRenderer.invoke('sys:controllers'),
  achievements: (gameId, refresh) => ipcRenderer.invoke('ach:get', gameId, refresh),
  achievementSummary: () => ipcRenderer.invoke('ach:summary'),
  findRaGames: (q) => ipcRenderer.invoke('ach:findRa', q),
  linkRaGame: (gameId, raId) => ipcRenderer.invoke('ach:linkRa', gameId, raId),
  testTrophyAccounts: () => ipcRenderer.invoke('ach:test'),
  openKeyPage: (url) => ipcRenderer.invoke('keys:open', url),
  watchKeyClipboard: (kind) => ipcRenderer.invoke('keys:watch', kind),
  keyFromClipboard: (kind) => ipcRenderer.invoke('keys:clipboard', kind),
  onKeyFound: listen('key-found'),
  localAccounts: () => ipcRenderer.invoke('keys:local'),
  onAchievements: listen('ach-new'),
  onAchievementSummary: listen('ach-summary'),
  onOverlayToast: listen('overlay-toast'),
  cancelSave: () => ipcRenderer.invoke('game:cancelSave'),
  onSaveProgress: listen('save-progress'),
  displays: () => ipcRenderer.invoke('sys:displays'),
  saveReport: () => ipcRenderer.invoke('log:report'),
  exportData: () => ipcRenderer.invoke('data:export'),
  inspectBackup: (file) => ipcRenderer.invoke('data:inspect', file),
  importData: (file) => ipcRenderer.invoke('data:import', file),
  systemInfo: () => ipcRenderer.invoke('sys:info'),
  pathExists: (p) => ipcRenderer.invoke('fs:exists', p),
  updateState: () => ipcRenderer.invoke('update:state'),
  checkUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: (splash) => ipcRenderer.invoke('update:install', splash),
  updateShown: () => ipcRenderer.send('update:shown'),
  onUpdateState: listen('update-state'),
  onPowerResume: listen('power-resume'),
  onOverlayNotice: listen('overlay-notice'),
  gameDetails: (gameId, refresh) => ipcRenderer.invoke('details:get', gameId, refresh),
  gameFiles: (gameId) => ipcRenderer.invoke('game:files', gameId),
  savePreview: (draft) => ipcRenderer.invoke('game:save-preview', draft),
  cloudStatus: () => ipcRenderer.invoke('cloud:status'),
  onCloudStatus: listen('cloud-status'),
  cloudSignIn: (provider, folder) => ipcRenderer.invoke('cloud:signIn', provider, folder),
  cloudCancelSignIn: () => ipcRenderer.invoke('cloud:cancelSignIn'),
  cloudSignOut: () => ipcRenderer.invoke('cloud:signOut'),
  cloudSyncNow: () => ipcRenderer.invoke('cloud:syncNow'),
  cloudPending: () => ipcRenderer.invoke('cloud:pending'),
  cloudFlush: () => ipcRenderer.invoke('cloud:flush'),
  gameCloud: (gameId) => ipcRenderer.invoke('cloud:game', gameId),
  cloudResolve: (gameId, choice) => ipcRenderer.invoke('cloud:resolve', gameId, choice),
  cloudVersions: (gameId) => ipcRenderer.invoke('cloud:versions', gameId),
  cloudRestore: (gameId, name) => ipcRenderer.invoke('cloud:restore', gameId, name),
  cloudRestoreChoice: (choice) => ipcRenderer.invoke('cloud:restoreChoice', choice),
  liveBackground: (gameId) => ipcRenderer.invoke('live:get', gameId),
  scanSteam: () => ipcRenderer.invoke('steam:scan'),
  importSteam: (appIds) => ipcRenderer.invoke('steam:import', appIds),
  onImportProgress: listen('import-progress'),
  storeHome: (refresh) => ipcRenderer.invoke('store:home', refresh),
  onStoreHome: listen('store-home'),
  storeSearch: (q) => ipcRenderer.invoke('store:search', q),
  storeBrowse: (q) => ipcRenderer.invoke('store:browse', q),
  storeTagInfo: (ids) => ipcRenderer.invoke('store:tagInfo', ids),
  storePage: (appId) => ipcRenderer.invoke('store:page', appId),
  storeOptionCount: (appId, title) => ipcRenderer.invoke('store:optionCount', appId, title),
  storeHltb: (appId, title) => ipcRenderer.invoke('store:hltb', appId, title),
  storeSteam: () => ipcRenderer.invoke('store:steam'),
  storeOpen: (appId, how) => ipcRenderer.invoke('store:open', appId, how),
  storeAddToLibrary: (appId, title) => ipcRenderer.invoke('store:addToLibrary', appId, title),
  storeSources: () => ipcRenderer.invoke('store:sources'),
  storeCatalogPreview: (url, requestId) => ipcRenderer.invoke('store:catalogPreview', url, requestId),
  storeCatalogCancel: (requestId) => ipcRenderer.invoke('store:catalogCancel', requestId),
  storeCatalogAdd: (requestId, url) => ipcRenderer.invoke('store:catalogAdd', requestId, url),
  storeSourceAdd: (url) => ipcRenderer.invoke('store:sourceAdd', url),
  storeSourceAddFile: () => ipcRenderer.invoke('store:sourceAddFile'),
  storeSourceAddPath: (file) => ipcRenderer.invoke('store:sourceAddPath', file),
  pathForFile: (file) => webUtils.getPathForFile(file),
  storeSourceRemove: (id) => ipcRenderer.invoke('store:sourceRemove', id),
  storeSourcesRefresh: () => ipcRenderer.invoke('store:sourcesRefresh'),
  storeSourceRefresh: (id) => ipcRenderer.invoke('store:sourceRefresh', id),
  storeClipboardUrl: () => ipcRenderer.invoke('store:clipboardUrl'),
  storeOptions: (appId, title, platform) => ipcRenderer.invoke('store:options', appId, title, platform),
  storeUnbind: (appId, key) => ipcRenderer.invoke('store:unbind', appId, key),
  storeLink: (uris, how) => ipcRenderer.invoke('store:link', uris, how),
  downloads: () => ipcRenderer.invoke('downloads:list'),
  downloadKinds: () => ipcRenderer.invoke('downloads:kinds'),
  onDownloads: listen('downloads'),
  downloadStart: (req) => ipcRenderer.invoke('downloads:start', req),
  downloadControl: (id, action) => ipcRenderer.invoke('downloads:control', id, action),
  downloadFiles: (id) => ipcRenderer.invoke('downloads:files', id),
  downloadSetFiles: (id, skip) => ipcRenderer.invoke('downloads:setFiles', id, skip),
  downloadPassword: (id, password) => ipcRenderer.invoke('downloads:password', id, password),
  downloadFolders: () => ipcRenderer.invoke('downloads:folders'),
  downloadDrives: () => ipcRenderer.invoke('downloads:drives'),
  downloadFolderAdd: (p) => ipcRenderer.invoke('downloads:folderAdd', p),
  downloadFolderBrowse: () => ipcRenderer.invoke('downloads:folderBrowse'),
  downloadFolderRemove: (p) => ipcRenderer.invoke('downloads:folderRemove', p),
  vrStatus: () => ipcRenderer.invoke('vr:status'),
  vrQuest: () => ipcRenderer.invoke('vr:quest'),
  onVrQuest: listen('vr-quest'),
  vrInstallOc: () => ipcRenderer.invoke('vr:installOc'),
  vrCheckOc: () => ipcRenderer.invoke('vr:checkOc'),
  onVrProgress: listen('vr-progress')
}

contextBridge.exposeInMainWorld('pcs', api)
// Язык нужен до загрузки интерфейса — иначе тексты в константах модулей останутся на старом языке
contextBridge.exposeInMainWorld('pcsLang', ipcRenderer.sendSync('lang:get'))
// Тема — тоже до первой отрисовки, чтобы светлая не мигала тёмной
contextBridge.exposeInMainWorld('pcsTheme', ipcRenderer.sendSync('theme:get'))
// Запустились из установщика обновления — версия (до интро играет экран «готово»), иначе null
contextBridge.exposeInMainWorld('pcsUpdated', ipcRenderer.sendSync('update:finished'))
// Запустились вместе с Windows сразу в трей — интро не играем: окно увидят позже, когда откроют
contextBridge.exposeInMainWorld('pcsHidden', ipcRenderer.sendSync('start:hidden'))
