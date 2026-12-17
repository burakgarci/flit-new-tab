// Bookmarks: the folder is tracked by id; tiles follow every change made anywhere in Chrome.
import { settings } from './store.js'
import { $, eventTarget, toast, menu, ask, openSettings, runAction } from './ui.js'
import { t } from './i18n.js'
import { askUseAsBackground } from './bg.js'

const FLIT = window.FLIT,
  MIME = 'application/x-flit'
export let folderId = null,
  bookmarks = []
let folderLost = () => {}
/**
 * @param {() => void} listener - Called when the folder is gone and no other is found.
 */
export const onLost = listener => (folderLost = listener)

const isFolder = node => node && !node.url
/**
 * @param {string} url
 * @returns {string} The host without "www.", or the input if it isn't a URL.
 */
export const hostOf = url => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
/**
 * Turns typed or pasted text into an address a tile can show.
 * @param {string} input - "example.com", "localhost:3000", a full URL, …
 * @returns {string} The URL, or '' if it can't be a tile.
 */
export const fixUrl = input => {
  // only addresses a tile can show; "localhost:3000" is a host, not a scheme
  let address = (input ?? '').trim()
  if (!address || /\s/.test(address)) return ''
  if (!/^[a-z][\w+.-]*:(?!\d)/i.test(address)) address = 'https://' + address
  try {
    const url = new URL(address),
      host = url.hostname
    if (!FLIT.SAFE_PROTOCOL.test(url.protocol)) return ''
    return /^https?:$/.test(url.protocol) && !/[.[]/.test(host) && host !== 'localhost' ? '' : url.href
  } catch {
    return ''
  }
}
/**
 * @returns {Array<{ id: string, index: number, title: string, url: string }>} The folder's links, as cached and drawn.
 */
export const linkList = () => bookmarks.map(({ id, index, title, url }) => ({ id, index, title, url }))
/**
 * Redraws the tiles once the folder is known.
 */
export const render = () => folderId && FLIT.render(linkList(), true) // before loadFolder() the cached tiles stay

async function findFolder() {
  const { folderId: storedId } = await chrome.storage.local.get('folderId')
  if (storedId) {
    try {
      const [folder] = await chrome.bookmarks.get(storedId)
      if (isFolder(folder)) return folder
    } catch {}
  }
  const { folderName } = await chrome.storage.sync.get('folderName') // another device (removing Flit clears this too)
  for (const title of [...new Set([folderName, 'Flit', 'btab'].filter(Boolean))]) {
    const match = (await chrome.bookmarks.search({ title })).find(isFolder)
    if (match) return match
  }
  return null
}
/**
 * Makes this the folder Flit shows and remembers it.
 * @param {chrome.bookmarks.BookmarkTreeNode} folder
 * @returns {Promise<void>}
 */
export async function useFolder(folder) {
  // write only on change: sync allows 120 writes a minute
  folderId = folder.id
  const [{ folderId: storedId }, { folderName }] = await Promise.all([
    chrome.storage.local.get('folderId'),
    chrome.storage.sync.get('folderName')
  ])
  if (storedId !== folder.id) await chrome.storage.local.set({ folderId: folder.id })
  if (folderName !== folder.title) await chrome.storage.sync.set({ folderName: folder.title })
}
/**
 * Reads the folder again and redraws if the links changed.
 * @returns {Promise<void>}
 */
export async function refresh() {
  const children = folderId && (await chrome.bookmarks.getChildren(folderId).catch(() => null))
  if (!children) {
    if (!(await loadFolder())) folderLost()
    return
  }
  bookmarks = children.filter(node => node.url && FLIT.isSafeUrl(node.url))
  const json = JSON.stringify(linkList())
  if (json !== localStorage.getItem('flit:links')) {
    localStorage.setItem('flit:links', json)
    render()
  }
}
/**
 * Finds the folder and shows its links.
 * @returns {Promise<chrome.bookmarks.BookmarkTreeNode | null>} The folder, or null if none was found.
 */
export async function loadFolder() {
  const folder = await findFolder()
  if (!folder) {
    folderId = null
    bookmarks = []
    localStorage.removeItem('flit:links')
    FLIT.render([], false)
    return null
  }
  await useFolder(folder)
  await refresh()
  return folder
}
/**
 * Creates "Flit" under Other bookmarks, unless a folder already exists.
 * @param {boolean} seedWithTopSites - Fill it with up to 8 most visited sites.
 * @returns {Promise<void>}
 */
export async function createFolder(seedWithTopSites) {
  const existing = await findFolder() // a retry, or another tab got there first
  if (existing) {
    await useFolder(existing)
    return refresh()
  }
  const roots = (await chrome.bookmarks.getTree())[0].children
  const otherBookmarks =
    roots.filter(root => root.folderType === 'other').sort((first, second) => second.syncing - first.syncing)[0] ??
    roots.find(root => root.id === '2') ??
    roots[roots.length > 1 ? 1 : 0]
  const folder = await chrome.bookmarks.create({ parentId: otherBookmarks.id, title: 'Flit' })
  let topSites = []
  if (seedWithTopSites) {
    // read once, then the access is given back
    try {
      topSites = await chrome.topSites.get()
    } catch {}
    chrome.permissions.remove({ permissions: ['topSites'] }).catch(() => {})
  }
  for (const site of topSites.filter(topSite => fixUrl(topSite.url)).slice(0, 8))
    await chrome.bookmarks
      .create({ parentId: folder.id, title: String(site.title ?? '').slice(0, 300), url: fixUrl(site.url) })
      .catch(() => {})
  await useFolder(folder)
  await refresh()
}
/**
 * v1 users keep their "btab" folder working; this offers, once, to rename it to "Flit".
 * @param {chrome.bookmarks.BookmarkTreeNode | null} folder
 * @returns {Promise<void>}
 */
export async function offerLegacyRename(folder) {
  if (folder?.title !== 'btab' || (await chrome.storage.local.get('legacyNote')).legacyNote) return
  chrome.storage.local.set({ legacyNote: 1 })
  toast(t('legacyFound'), t('renameToFlit'), () => chrome.bookmarks.update(folder.id, { title: 'Flit' }), 12000)
}

let refreshTimer
const refreshSoon = () => {
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => refresh().catch(() => {}), 60)
}
const isOurFolder = (...ids) => folderId && ids.includes(folderId)
chrome.bookmarks.onCreated.addListener((id, node) => isOurFolder(node.parentId) && refreshSoon())
chrome.bookmarks.onRemoved.addListener(id => {
  if (id !== folderId) {
    if (folderId) refreshSoon()
    return
  }
  // a removed parent takes ours too
  loadFolder()
    .then(folder => folder || folderLost())
    .catch(() => {})
})
chrome.bookmarks.onChanged.addListener((id, changes) =>
  id === folderId ? chrome.storage.sync.set({ folderName: changes.title }) : refreshSoon()
)
chrome.bookmarks.onMoved.addListener((id, move) =>
  id === folderId ? refreshSoon() : isOurFolder(move.parentId, move.oldParentId) && refreshSoon()
)
chrome.bookmarks.onChildrenReordered.addListener(id => isOurFolder(id) && refreshSoon())
chrome.bookmarks.onImportEnded.addListener(refreshSoon)

/**
 * @param {string} url - Already checked with fixUrl().
 * @param {string} title - The host is used when empty.
 * @returns {Promise<void>}
 */
export async function addLink(url, title) {
  if (!folderId) return
  try {
    await chrome.bookmarks.create({ parentId: folderId, url, title: title || hostOf(url) })
    toast(t('added'))
  } catch {
    toast(t('failed'))
  }
}
async function deleteLink(link) {
  await chrome.bookmarks.remove(link.id)
  toast(
    t('deleted'),
    t('undo'),
    () => chrome.bookmarks.create({ parentId: link.parentId, index: link.index, title: link.title, url: link.url }),
    6000
  )
}
const isWebUrl = url => /^https?:/i.test(url)
const openUrl = url =>
  settings.newTab ? chrome.tabs.create({ url }) : isWebUrl(url) ? (location.href = url) : chrome.tabs.update({ url })

/* Add / edit dialog */
const linkDialog = $('#dlg'),
  titleField = linkDialog.querySelector('[name=title]'),
  urlField = linkDialog.querySelector('[name=url]')
/**
 * Opens the add / edit dialog.
 * @param {chrome.bookmarks.BookmarkTreeNode} [link] - The link to edit; omit to add one.
 */
export function openLinkDialog(link) {
  titleField.value = link?.title ?? ''
  urlField.value = link?.url ?? ''
  linkDialog.returnValue = ''
  linkDialog.onclose = async () => {
    if (linkDialog.returnValue !== 'ok') return
    const url = fixUrl(urlField.value),
      title = titleField.value.trim() || hostOf(url)
    if (!url) return toast(t('badUrl'))
    if (!link) return addLink(url, title)
    await chrome.bookmarks.update(link.id, { title, url }).catch(() => toast(t('failed')))
  }
  linkDialog.showModal()
  ;(link ? titleField : urlField).focus()
}

/* Right-click menu */
document.addEventListener('contextmenu', event => {
  if (eventTarget(event).closest('#panel, dialog, input, select, #welcome, #credit-pop')) return
  event.preventDefault()
  const tile = eventTarget(event).closest('.tile[data-id]'),
    link = tile && bookmarks.find(bookmark => bookmark.id === tile.dataset.id)
  if (link)
    menu(event.clientX, event.clientY, [
      [t('openTab'), () => chrome.tabs.create({ url: link.url, active: false })],
      [t('openWindow'), () => chrome.windows.create({ url: link.url })],
      [t('openPrivate'), () => chrome.windows.create({ url: link.url, incognito: true })],
      null,
      [t('edit'), () => openLinkDialog(link)],
      [t('copyUrl'), () => navigator.clipboard.writeText(link.url).then(() => toast(t('copied')))],
      null,
      [t('delete'), () => deleteLink(link), 'danger']
    ])
  else if (folderId)
    menu(
      event.clientX,
      event.clientY,
      [
        [t('addLink'), () => openLinkDialog()],
        bookmarks.length > 1 && [
          t('openAll', bookmarks.length),
          async () => {
            if (await ask(t('openAllAsk', bookmarks.length), t('open')))
              bookmarks.forEach(bookmark => chrome.tabs.create({ url: bookmark.url, active: false }))
          }
        ],
        [t('manage'), () => chrome.tabs.create({ url: 'chrome://bookmarks/?id=' + folderId })],
        null,
        [t('changeBg'), () => openSettings('bg')],
        [t('settings'), () => openSettings()]
      ].filter(item => item !== false)
    )
})
document.addEventListener('click', event => {
  if (eventTarget(event).closest('#add-tile')) return openLinkDialog()
  const tile = eventTarget(event).closest('.tile[href]') // chrome://, file:// … can't be opened by a plain link from this page
  if (tile && !isWebUrl(tile.href) && event.button === 0) {
    event.preventDefault()
    runAction(() => openUrl(tile.href))
  }
})

/* Drag to reorder; drop a link to add it, an image to use it as background */
const linksNav = $('#links')
let draggedLink = null
const clearDropMarks = () =>
  document.querySelectorAll('.tile.over').forEach(tile => tile.classList.remove('over', 'after'))
linksNav.addEventListener('dragstart', event => {
  const tile = event.target.closest('.tile[data-id]')
  if (!tile) return
  draggedLink = bookmarks.find(bookmark => bookmark.id === tile.dataset.id)
  event.dataTransfer.setData(MIME, draggedLink.id)
  event.dataTransfer.setData('text/uri-list', draggedLink.url)
  event.dataTransfer.effectAllowed = 'move'
  tile.classList.add('dragging')
})
linksNav.addEventListener('dragend', event => {
  event.target.classList?.remove('dragging')
  draggedLink = null
  clearDropMarks()
})
document.addEventListener('dragover', event => {
  const types = event.dataTransfer.types
  if (types.includes(MIME)) {
    event.preventDefault()
    clearDropMarks()
    const tile = eventTarget(event).closest('.tile[data-id]')
    if (tile && draggedLink && tile.dataset.id !== draggedLink.id)
      tile.classList.add('over', ...(draggedLink.index < +tile.dataset.index ? ['after'] : []))
  } else if (types.includes('Files') || types.includes('text/uri-list')) {
    event.preventDefault()
    document.body.classList.add('drop')
  }
})
document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) document.body.classList.remove('drop')
})
document.addEventListener('drop', event => {
  event.preventDefault()
  document.body.classList.remove('drop')
  clearDropMarks()
  const transfer = event.dataTransfer
  if (transfer.types.includes(MIME)) {
    const tile = eventTarget(event).closest('.tile[data-id]'),
      moved = bookmarks.find(bookmark => bookmark.id === transfer.getData(MIME))
    if (!tile || !moved || tile.dataset.id === moved.id) return
    const targetIndex = +tile.dataset.index // bookmark index (sub-folders included)
    return chrome.bookmarks.move(moved.id, {
      parentId: folderId,
      index: moved.index < targetIndex ? targetIndex + 1 : targetIndex
    })
  }
  const imageFile = [...transfer.files].find(file => file.type.startsWith('image/'))
  if (imageFile) return askUseAsBackground(imageFile)
  const url = fixUrl((transfer.getData('text/uri-list') || transfer.getData('text/plain')).split('\n')[0])
  if (url) addLink(url, '')
})
document.addEventListener('paste', event => {
  if (eventTarget(event).closest('input, textarea, [contenteditable]')) return
  const imageFile = [...event.clipboardData.files].find(file => file.type.startsWith('image/'))
  if (imageFile) return askUseAsBackground(imageFile)
  const url = fixUrl(event.clipboardData.getData('text'))
  if (url) addLink(url, '')
})
addEventListener('keydown', event => {
  const digit = /^Digit([1-9])$/.exec(event.code) // event.code: works on every keyboard layout
  if (digit && settings.keys && event.altKey && !event.ctrlKey && !event.metaKey && bookmarks[digit[1] - 1]) {
    event.preventDefault()
    const { url } = bookmarks[digit[1] - 1]
    runAction(() => openUrl(url))
  }
})
