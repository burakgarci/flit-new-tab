// Settings window, loaded on first open. Categories on the left, the chosen one on the right.
import { settings, save, getSetting, patchFor, replaceSettings, onSettingsChange } from './store.js'
import { $, eventTarget, h, icon, ICONS, toast, ask } from './ui.js'
import { t, LANGS, loadLang } from './i18n.js'
import { buildLogo, play } from './logo.js'
import * as links from './links.js'
import * as background from './bg.js'

const FLIT = window.FLIT,
  panel = $('#panel')
let category = 'bg',
  bgTab = settings.bg.mode

/**
 * @param {string | null} [requestedCategory] - Section to show; the last one if omitted.
 */
export function open(requestedCategory) {
  category = requestedCategory ?? category
  bgTab = settings.bg.mode
  if (!panel.open) panel.show()
  updatePanel()
  fillFolderList()
}
export const close = () => panel.open && panel.close()
/**
 * @param {string | null} [requestedCategory]
 */
export const toggle = requestedCategory => (panel.open ? close() : open(requestedCategory))
panel.addEventListener('close', () => location.hash && history.replaceState(null, '', location.pathname))
panel.querySelector('[data-close]').onclick = close
const pickerOpen = () => {
  try {
    return !!panel.querySelector('select:open')
  } catch {
    return false
  }
}
// Esc closes an open list first
addEventListener('keydown', event => {
  if (event.key === 'Escape' && !document.querySelector('#dlg[open], #ask[open]') && !pickerOpen()) close()
})
document.addEventListener('pointerdown', event => {
  if (panel.open && !eventTarget(event).closest('#panel, #gear, #toast, #menu, #dlg, #ask')) close()
})

const body = panel.querySelector('.body')
body.addEventListener('scroll', () => body.classList.toggle('scrolled', body.scrollTop > 2), { passive: true })
$('#cats').onclick = event => {
  const button = event.target.closest('[data-cat]')
  if (button && button.dataset.cat !== category) {
    category = button.dataset.cat
    body.scrollTop = 0
    updatePanel()
  }
}
// view only: the saved background changes when a tile is picked
$('#bg-tabs').onclick = event => {
  const button = event.target.closest('[data-tab]')
  if (!button) return
  bgTab = button.dataset.tab
  updatePanel()
}

function change(path, value) {
  save(patchFor(path, value))
  if (path === 'lang') loadLang()
  if (path === 'newTab' || path === 'addTile') links.render()
  if (path === 'credit') background.showCredit() // fit, dim and blur are CSS only (boot.js apply)
  updatePanel()
}
panel.querySelectorAll('.seg[data-key]').forEach(segment =>
  segment.addEventListener('click', event => {
    const button = event.target.closest('button[data-v]')
    if (button) change(segment.dataset.key, isNaN(button.dataset.v) ? button.dataset.v : +button.dataset.v)
  })
)
panel
  .querySelectorAll('input[data-key]')
  .forEach(input =>
    input.addEventListener('input', () =>
      change(input.dataset.key, input.type === 'checkbox' ? input.checked : +input.value)
    )
  )
const fillRange = range =>
  range.style.setProperty('--p', ((range.value - range.min) / (range.max - range.min)) * 100 + '%') // accent up to the thumb
panel.querySelectorAll('.row > .seg').forEach(segment => {
  // each choice group is named by its row label
  const label = segment.previousElementSibling
  label.id ||= 'l-' + segment.dataset.key.replace('.', '-')
  segment.setAttribute('role', 'group')
  segment.setAttribute('aria-labelledby', label.id)
})

/* Galleries */
const named = (button, id, key) => {
  button.dataset.id = id
  button.dataset.i18nTitle = key
  button.title = t(key)
  button.ariaLabel = t(key)
  return button
}
async function onBingClick() {
  if (!(await chrome.permissions.request(background.BING))) return // must come first: it needs the click
  if (!(await background.getRecord('bing'))) toast(t('loading'))
  if (await background.fetchBingImage(true)) background.pickBackground({ mode: 'image', image: 'bing' }, true)
  else toast(t('bingFail'))
}
const iconTile = (iconName, id, key, onclick) => {
  const label = h('span', { textContent: t(key) })
  label.dataset.i18n = key
  const button = h('button', { className: 'ico', onclick }, icon(ICONS[iconName]), label)
  button.dataset.id = id
  return button
}
const thumbUrls = {}
async function updateStoredTiles() {
  // your last image and today's Bing image, as thumbnails
  for (const id of ['custom', 'bing']) {
    const button = $(`#g-image [data-id=${id}]`),
      record = button && (await background.getRecord(id))
    if (!button) continue
    if (thumbUrls[id]) URL.revokeObjectURL(thumbUrls[id])
    thumbUrls[id] = record ? URL.createObjectURL(record.blob) : null
    button.style.backgroundImage = record ? `url(${thumbUrls[id]})` : ''
    button.classList.toggle('has', !!record)
    if (id === 'custom') button.hidden = !record
  }
}
background.wallpapers.then(wallpapers => {
  $('#g-image').replaceChildren(
    ...wallpapers.map(wallpaper => {
      const button = h('button', {
        style: `background-image:url(${wallpaper.thumb})`,
        title: wallpaper.title || wallpaper.author,
        onclick: () => background.pickBackground({ mode: 'image', image: wallpaper.id })
      })
      button.dataset.id = wallpaper.id
      return button
    }),
    iconTile('sun', 'bing', 'bing', onBingClick),
    Object.assign(
      iconTile('upload', 'custom', 'ownImage', () => background.pickBackground({ mode: 'image', image: 'custom' })),
      { hidden: true }
    ),
    iconTile('upload', 'upload', 'upload', () => $('#file').click())
  )
  updateStoredTiles()
  updatePanel()
})
$('#g-gradient').replaceChildren(
  ...FLIT.gradients.map((gradient, index) => {
    const button = h('button', {
      style: `background:linear-gradient(135deg,${gradient[0]},${gradient[1]})`,
      ariaLabel: `${gradient[0]} – ${gradient[1]}`,
      onclick: () => background.pickBackground({ mode: 'gradient', gradient: index })
    })
    button.dataset.i = index
    return button
  })
)
const colorPicker = h('input', {
  type: 'color',
  hidden: true,
  oninput: () => background.pickBackground({ mode: 'color', color: colorPicker.value })
})
$('#g-color').replaceChildren(
  ...FLIT.colors.map(color => {
    const button = h('button', {
      style: `background:${color}`,
      ariaLabel: color,
      onclick: () => background.pickBackground({ mode: 'color', color })
    })
    button.dataset.c = color
    return button
  }),
  named(
    h('button', {
      className: 'pick',
      onclick: () => {
        colorPicker.value = settings.bg.color
        colorPicker.click()
      }
    }),
    'pick',
    'customColor'
  ),
  colorPicker
)
$('#file').onchange = event => {
  const file = event.target.files[0]
  if (file) background.setCustomImage(file)
  event.target.value = ''
}

/* Behavior */
const autoOption = new Option(t('langAuto'), 'auto')
autoOption.dataset.i18n = 'langAuto'
$('#lang').replaceChildren(autoOption, ...Object.entries(LANGS).map(([code, name]) => new Option(name, code)))
$('#lang').onchange = event => change('lang', event.target.value)
$('#folder').onchange = async event => {
  try {
    const [folder] = await chrome.bookmarks.get(event.target.value)
    await links.useFolder(folder)
    await links.refresh()
  } catch {
    // the folder was deleted meanwhile
    toast(t('failed'))
    fillFolderList()
  }
}
async function fillFolderList() {
  const folderOptions = []
  const walk = (nodes, parentPath) =>
    nodes.forEach(node => {
      if (node.url) return
      const path = parentPath ? `${parentPath} / ${node.title}` : node.title
      if (node.parentId && node.parentId !== '0') folderOptions.push([node.id, path])
      walk(node.children ?? [], node.parentId === '0' ? node.title : path)
    })
  walk((await chrome.bookmarks.getTree())[0].children, '')
  $('#folder').replaceChildren(...folderOptions.map(([id, path]) => new Option(path, id, false, id === links.folderId)))
}

/* Data — backup, restore, reset. Bookmarks are never deleted. */
const checkedBoxes = attribute =>
  Object.fromEntries(
    [...panel.querySelectorAll(`[${attribute}]`)].map(input => [input.getAttribute(attribute), input.checked])
  )
const asDataUrl = blob =>
  new Promise(resolve => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.readAsDataURL(blob)
  })
async function updateDataInfo() {
  $('#ex-links').textContent = t('exLinks', links.bookmarks.length)
  const imageBox = panel.querySelector('[data-ex=image]')
  imageBox.disabled = !(await background.getRecord('custom'))
  if (imageBox.disabled) imageBox.checked = false
}
$('#export').onclick = async () => {
  const include = checkedBoxes('data-ex'),
    backup = { flit: 2, date: new Date().toISOString() }
  if (include.settings) backup.settings = settings
  if (include.links) backup.links = links.bookmarks.map(({ title, url }) => ({ title, url }))
  if (include.image) {
    const record = await background.getRecord('custom')
    if (record) backup.image = await asDataUrl(record.blob)
  }
  const downloadLink = h('a', { download: `flit-backup-${backup.date.slice(0, 10)}.json` })
  downloadLink.href = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }))
  downloadLink.click()
  setTimeout(() => URL.revokeObjectURL(downloadLink.href), 1000)
}
$('#import').onchange = async event => {
  const file = event.target.files[0]
  event.target.value = ''
  let backup
  try {
    if (!file || file.size > 30e6) throw 0
    backup = JSON.parse(await file.text())
    if (!backup || typeof backup !== 'object' || !(backup.settings || backup.links || backup.image)) throw 0
  } catch {
    return toast(t('badFile'))
  }
  const imported = []
  if (backup.settings && typeof backup.settings === 'object') {
    replaceSettings(backup.settings)
    save({})
    imported.push(t('doneSettings'))
  }
  if (Array.isArray(backup.links) && links.folderId) {
    const existingUrls = new Set(links.bookmarks.map(bookmark => bookmark.url))
    let addedCount = 0
    for (const link of backup.links.slice(0, 2000)) {
      const url = typeof link?.url === 'string' && link.url.length < 4096 && links.fixUrl(link.url)
      if (!url || existingUrls.has(url)) continue
      await chrome.bookmarks.create({
        parentId: links.folderId,
        title: String(link.title || '').slice(0, 300) || links.hostOf(url),
        url
      })
      existingUrls.add(url)
      addedCount++
    }
    imported.push(t('doneLinks', addedCount))
  }
  if (typeof backup.image === 'string' && /^data:image\/(png|jpeg|webp|gif|avif);base64,/.test(backup.image)) {
    await background.setCustomImage(await (await fetch(backup.image)).blob(), !backup.settings)
    imported.push(t('doneImage'))
  }
  toast(t('imported', imported.join(', ')))
  updateDataInfo()
}
async function reset(choices) {
  if (choices.settings) {
    await chrome.storage.sync.remove('settings')
    localStorage.removeItem('flit:s')
  }
  if (choices.images) {
    await chrome.permissions.remove(background.BING).catch(() => {})
    await new Promise(resolve => {
      const request = indexedDB.deleteDatabase('flit')
      request.onsuccess = request.onerror = request.onblocked = resolve
    })
    if (!choices.settings && /^(custom|bing)$/.test(settings.bg.image)) {
      // don't leave the page pointing at a deleted image
      const fixedSettings = FLIT.merge(settings, { bg: { image: FLIT.defaults.bg.image } })
      localStorage.setItem('flit:s', JSON.stringify(fixedSettings))
      await chrome.storage.sync.set({ settings: fixedSettings })
    }
  }
  if (choices.folder) {
    await chrome.storage.sync.remove('folderName')
    await chrome.storage.local.clear()
    localStorage.removeItem('flit:links')
  }
  location.replace(location.pathname)
}
const resetChoices = () => {
  const choices = checkedBoxes('data-rs')
  $('#reset').disabled = !Object.values(choices).some(Boolean)
  return choices
}
panel.querySelectorAll('[data-rs]').forEach(input => (input.onchange = resetChoices))
$('#reset').onclick = async () => {
  const choices = resetChoices()
  if (await ask(t('resetAsk'), t('reset'), true)) reset(choices)
}

/* About */
const buildAboutLogo = () => buildLogo($('#replay'), true)
buildAboutLogo()
document.addEventListener('flit:lang', buildAboutLogo)
$('#replay').onclick = () => play($('#replay'))

const VERSION = chrome.runtime.getManifest().version
function updatePanel() {
  if (!panel.open) return
  $('#ver').textContent = t('version', VERSION)
  const pageLang = document.documentElement.lang // privacy text: the page language, else English
  const docs = [...panel.querySelectorAll('.doc[data-lang]')]
  docs.forEach(
    doc => (doc.hidden = doc.dataset.lang !== (docs.some(other => other.dataset.lang === pageLang) ? pageLang : 'en'))
  )
  if (category === 'data') updateDataInfo()
  panel
    .querySelectorAll('[data-cat]')
    .forEach(element =>
      element.tagName === 'SECTION'
        ? (element.hidden = element.dataset.cat !== category)
        : element.classList.toggle('on', element.dataset.cat === category)
    )
  panel
    .querySelectorAll('.seg[data-key]')
    .forEach(segment =>
      segment
        .querySelectorAll('button')
        .forEach(button => button.classList.toggle('on', button.dataset.v === String(getSetting(segment.dataset.key))))
    )
  panel
    .querySelectorAll('input[data-key]')
    .forEach(input =>
      input.type === 'checkbox'
        ? (input.checked = !!getSetting(input.dataset.key))
        : (input.value = getSetting(input.dataset.key))
    )
  panel.querySelectorAll('input[type=range]').forEach(fillRange)
  const bg = settings.bg
  $('#bg-tabs')
    .querySelectorAll('button')
    .forEach(button => button.classList.toggle('on', button.dataset.tab === bgTab))
  ;['image', 'gradient', 'color'].forEach(mode => ($('#g-' + mode).hidden = bgTab !== mode))
  ;['#r-fit', '#r-blur', '#r-credit'].forEach(selector => ($(selector).hidden = bgTab !== 'image'))
  $('#g-image')
    .querySelectorAll('button')
    .forEach(button => button.classList.toggle('on', bg.mode === 'image' && button.dataset.id === bg.image))
  $('#g-gradient')
    .querySelectorAll('button')
    .forEach(button => button.classList.toggle('on', bg.mode === 'gradient' && +button.dataset.i === bg.gradient))
  $('#g-color')
    .querySelectorAll('button[data-c]')
    .forEach(button => button.classList.toggle('on', bg.mode === 'color' && button.dataset.c === bg.color))
  $('#g-color .pick').classList.toggle('on', bg.mode === 'color' && !FLIT.colors.includes(bg.color))
  $('#lang').value = settings.lang
  panel
    .querySelectorAll('.seg button, .grid > button:not([data-id=upload])')
    .forEach(button => button.setAttribute('aria-pressed', button.classList.contains('on'))) // the choice is heard, not only seen
  panel
    .querySelectorAll('#cats [data-cat]')
    .forEach(element =>
      element.dataset.cat === category
        ? element.setAttribute('aria-current', 'true')
        : element.removeAttribute('aria-current')
    )
}
document.addEventListener('flit:bg', updatePanel)
document.addEventListener('flit:imgs', updateStoredTiles)
document.addEventListener('flit:lang', updatePanel)
onSettingsChange(updatePanel)
