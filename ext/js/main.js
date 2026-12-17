// Entry point. boot.js and paint.js have already drawn the cached page; this brings it up to date.
import { settings, initSettings, onSettingsChange } from './store.js'
import { loadLang, t } from './i18n.js'
import { $, openSettings } from './ui.js'
import * as links from './links.js'
import * as background from './bg.js'

const FLIT = window.FLIT
const showWelcome = folder => import('./welcome.js').then(welcome => welcome.show(folder))
links.onLost(() => showWelcome(null))
onSettingsChange(() => { loadLang(); links.render(); background.showBackground() })       // settings changed in another tab, device or by import
document.addEventListener('flit:lang', () => {
  FLIT.addLabel = t('addLink')
  document.querySelectorAll('#add-tile').forEach(button => (button.title = button.ariaLabel = FLIT.addLabel))
})
$('#gear').onclick = () => openSettings(null, true)

await Promise.all([loadLang(), initSettings()])
const folder = await links.loadFolder()
if (!folder || !(await chrome.storage.local.get('welcomed')).welcomed) showWelcome(folder); else links.offerLegacyRename(folder)
background.showStoredImage(); background.showCredit()
if (settings.bg.mode === 'image' && settings.bg.image === 'bing') background.fetchBingImage()
if (location.hash === '#settings') openSettings()
