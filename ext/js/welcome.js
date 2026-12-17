// First run (and after a reset): the logo opens, then either "Get started" or "Continue" with the folder we found.
import { $, toast } from './ui.js'
import { t } from './i18n.js'
import { buildLogo, play } from './logo.js'
import * as links from './links.js'

const welcomeEl = $('#welcome'),
  text = welcomeEl.querySelector('p'),
  startButton = $('#start')
let foundFolder = null

function updateText() {
  buildLogo($('#logo'), welcomeEl.classList.contains('open'))
  text.textContent =
    t('welcomeText') +
    ' ' +
    (foundFolder ? t('foundFolder', foundFolder.title, links.bookmarks.length) : t('welcomeNew'))
  startButton.textContent = t(foundFolder ? 'continue' : 'start')
}
document.addEventListener('flit:lang', updateText)

/**
 * Shows the welcome screen.
 * @param {chrome.bookmarks.BookmarkTreeNode | null} folder - A folder found from before, or null to create one.
 */
export function show(folder) {
  foundFolder = folder
  updateText()
  if (!welcomeEl.hidden) return
  welcomeEl.hidden = false
  requestAnimationFrame(() => {
    welcomeEl.classList.add('open')
    play($('#logo'))
  })
}
startButton.onclick = async () => {
  const topSitesAllowed = !foundFolder && chrome.permissions.request({ permissions: ['topSites'] }).catch(() => false) // first: it needs the click
  startButton.disabled = true
  try {
    if (!foundFolder) await links.createFolder(await topSitesAllowed)
    await chrome.storage.local.set({ welcomed: 1 })
  } catch {
    return toast(t('failed'))
  } finally {
    startButton.disabled = false
  }
  welcomeEl.hidden = true
  welcomeEl.classList.remove('open')
  if (foundFolder) links.offerLegacyRename(foundFolder)
  else toast(t('created'), null, null, 10000)
}
