// Settings: defaults and first-paint copy live in boot.js; chrome.storage.sync is the source of truth.
const FLIT = window.FLIT
export let settings = FLIT.settings
const listeners = new Set()
export const onSettingsChange = listener => listeners.add(listener)           // called when settings arrive from elsewhere (sync, import, another tab)
export const getSetting = path => path.split('.').reduce((object, key) => object?.[key], settings)
export const patchFor = (path, value) => { const [key, subKey] = path.split('.'); return subKey ? { [key]: { [subKey]: value } } : { [key]: value } }

const keepLocally = () => { FLIT.settings = settings; localStorage.setItem('flit:s', JSON.stringify(settings)); FLIT.apply(settings) }
let syncTimer = 0
const flushSync = () => { if (!syncTimer) return; clearTimeout(syncTimer); syncTimer = 0; chrome.storage.sync.set({ settings }).catch(() => {}) }
export function save(patch) {
  settings = FLIT.merge(settings, patch); keepLocally()
  clearTimeout(syncTimer)                              // sliders fire often; sync allows 120 writes/min
  syncTimer = setTimeout(flushSync, 400)
}
addEventListener('pagehide', flushSync)                    // closing the tab or opening a link keeps the last change
document.addEventListener('visibilitychange', () => document.hidden && flushSync())
export function replaceSettings(next) {
  settings = FLIT.merge(FLIT.defaults, next); keepLocally()
  listeners.forEach(listener => listener())
}
const sameAsCurrent = candidate => JSON.stringify(FLIT.merge(FLIT.defaults, candidate)) === JSON.stringify(settings)

export async function initSettings() {
  const { settings: synced, wallpaperEnabled } = await chrome.storage.sync.get(['settings', 'wallpaperEnabled'])
  if (synced) { if (!sameAsCurrent(synced)) replaceSettings(synced) }
  else {                                                 // first run, or upgrade from v1.x
    if (wallpaperEnabled === false) { save({ bg: { mode: 'color' } }); listeners.forEach(listener => listener()) }
    chrome.storage.sync.set({ settings })
  }
  ;['background-image', 'background-last-update', 'using-direct-url'].forEach(key => localStorage.removeItem(key))
}
chrome.storage.onChanged.addListener((changes, area) => {
  const synced = area === 'sync' && changes.settings?.newValue
  if (synced && !sameAsCurrent(synced)) replaceSettings(synced)
})
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => FLIT.apply(settings))
