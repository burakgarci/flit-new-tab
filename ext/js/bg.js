// Background: bundled wallpapers, gradients, colors; your own image and Bing are kept in IndexedDB.
import { settings, save } from './store.js'
import { $, eventTarget, h, icon, ICONS, toast, ask } from './ui.js'
import { t, currentLang } from './i18n.js'

const FLIT = window.FLIT
export const BING = { origins: ['https://www.bing.com/*'] }
export const wallpapers = fetch('wallpapers/wallpapers.json')
  .then(response => response.json())
  .catch(() => [])
export let storedImageUrl = null

let dbPromise = null // one connection per page, let go when a reset deletes the database
const openDb = () =>
  (dbPromise ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('flit', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('kv')
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      resolve(db)
    }
    request.onerror = () => {
      dbPromise = null
      reject(request.error)
    }
  }))
const withStore = async (mode, operation) => {
  const transaction = (await openDb()).transaction('kv', mode),
    request = operation(transaction.objectStore('kv'))
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request.result)
    transaction.onerror = () => reject(transaction.error)
  })
}
/**
 * @param {string} key - "custom" or "bing".
 * @returns {Promise<object | null>} The stored record, or null.
 */
export const getRecord = key => withStore('readonly', store => store.get(key)).catch(() => null)
/**
 * @param {string} key - "custom" or "bing".
 * @param {object} value - At least { blob }.
 * @returns {Promise<void>}
 */
export const putRecord = (key, value) => withStore('readwrite', store => store.put(value, key))
const usesStoredImage = () => settings.bg.mode === 'image' && /^(custom|bing)$/.test(settings.bg.image)
const notifyBackgroundChanged = () => document.dispatchEvent(new Event('flit:bg'))
const notifyImagesChanged = () => document.dispatchEvent(new Event('flit:imgs')) // your image or Bing's was replaced

let storedImageKey = null
/**
 * Shows your own image or Bing's when the settings use one.
 * @param {boolean} [imageChanged] - The stored image itself changed, so it is read again.
 * @returns {Promise<void>}
 */
export async function showStoredImage(imageChanged) {
  if (!usesStoredImage()) return
  if (!imageChanged && storedImageUrl && storedImageKey === settings.bg.image)
    return FLIT.paintBackground(settings, storedImageUrl)
  const record = await getRecord(settings.bg.image)
  if (!record) return
  if (storedImageUrl) URL.revokeObjectURL(storedImageUrl)
  storedImageUrl = URL.createObjectURL(record.blob)
  storedImageKey = settings.bg.image
  FLIT.paintBackground(settings, storedImageUrl)
  notifyBackgroundChanged()
}
/**
 * Repaints the background and the photo credit from the current settings.
 * @param {boolean} [imageChanged] - The stored image itself changed.
 * @returns {Promise<void>}
 */
export async function showBackground(imageChanged) {
  if (!usesStoredImage() && storedImageUrl) {
    URL.revokeObjectURL(storedImageUrl)
    storedImageUrl = storedImageKey = null
  }
  FLIT.paintBackground(settings)
  await showStoredImage(imageChanged)
  showCredit()
  notifyBackgroundChanged()
}
/**
 * Saves a background choice and shows it.
 * @param {object} bg - Partial `bg` settings.
 * @param {boolean} [imageChanged]
 */
export const pickBackground = (bg, imageChanged) => {
  save({ bg })
  showBackground(imageChanged)
}

/**
 * Asks before using a dropped or pasted image as the background.
 * @param {Blob} file
 * @returns {Promise<void>}
 */
export const askUseAsBackground = async file => {
  if (await ask(t('setAsBg'), t('use'))) setCustomImage(file)
}
/**
 * Stores an image as your own background, scaled down to 4K WebP if it is large.
 * @param {Blob} file
 * @param {boolean} [useNow=true] - Also switch the background to it.
 * @returns {Promise<void>}
 */
export async function setCustomImage(file, useNow = true) {
  let blob = file
  try {
    const bitmap = await createImageBitmap(file),
      scale = Math.min(1, 3840 / Math.max(bitmap.width, bitmap.height))
    if (scale < 1 || file.size > 4e6) {
      // keep IndexedDB small: at most 4K on the long side, webp
      const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.88 })
    }
    bitmap.close()
  } catch {
    return toast(t('badFile'))
  }
  try {
    await putRecord('custom', { blob })
  } catch {
    return toast(t('failed'))
  }
  notifyImagesChanged()
  if (useNow) save({ bg: { mode: 'image', image: 'custom' } })
  showBackground(true)
}
// nothing about the user goes with it
const anonymousRequest = () => ({
  credentials: 'omit',
  referrerPolicy: 'no-referrer',
  signal: AbortSignal.timeout(15000)
})
const BING_FAILED_AT = 'flit:bingFail'
/**
 * Downloads Bing's image of the day once a day, if the permission was given. The new image shows on the next tab.
 * @param {boolean} [userAsked] - Skip the one-hour wait after a failure.
 * @returns {Promise<boolean>} Whether today's image is stored.
 */
export async function fetchBingImage(userAsked) {
  if (!(await chrome.permissions.contains(BING))) return false
  const record = await getRecord('bing'),
    today = new Date().toDateString()
  if (record?.day === today) return true
  if (!userAsked && Date.now() - (+localStorage.getItem(BING_FAILED_AT) || 0) < 36e5) return false // offline: retry in an hour, not on every tab
  try {
    const market = currentLang() === 'tr' ? 'tr-TR' : 'en-US'
    const image = (
      await (
        await fetch(`https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=${market}`, anonymousRequest())
      ).json()
    ).images[0]
    const sizeSuffix = screen.width * devicePixelRatio > 1920 ? '_UHD.jpg' : '_1920x1080.jpg'
    const imageUrl = new URL(image.urlbase + sizeSuffix, 'https://www.bing.com')
    if (imageUrl.origin !== 'https://www.bing.com') throw 0
    const blob = await (await fetch(imageUrl, anonymousRequest())).blob()
    if (!blob.type.startsWith('image/')) throw 0
    const page = /^https:\/\//.test(image.copyrightlink) ? image.copyrightlink : ''
    await putRecord('bing', {
      blob,
      day: today,
      credit: { name: String(image.title || image.copyright || 'Bing'), loc: String(image.copyright || ''), page }
    })
    localStorage.removeItem(BING_FAILED_AT)
    notifyImagesChanged()
    return true
  } catch {
    localStorage.setItem(BING_FAILED_AT, Date.now())
    return false
  }
}

/* Photo credit: a quiet name in the corner; click for the card */
const creditCard = $('#credit-pop'),
  creditButton = $('#credit')
async function currentCredit() {
  const bg = settings.bg
  if (!settings.credit || bg.mode !== 'image' || bg.image === 'custom') return null
  if (bg.image === 'bing') {
    const credit = (await getRecord('bing'))?.credit
    return (
      credit && {
        ...credit,
        by: 'Bing',
        thumb: () => storedImageUrl,
        file: () => storedImageUrl,
        fileName: 'flit-bing.jpg'
      }
    )
  }
  const wallpaper = (await wallpapers).find(candidate => candidate.id === bg.image)
  return (
    wallpaper?.username && {
      name: wallpaper.author,
      user: wallpaper.username,
      page: wallpaper.page,
      loc: wallpaper.location,
      by: 'Unsplash',
      thumb: () => wallpaper.thumb,
      file: () => `wallpapers/${wallpaper.id}.webp`,
      fileName: `flit-${wallpaper.id}.webp`
    }
  )
}
/**
 * Shows or hides the photo credit for the current background.
 * @returns {Promise<void>}
 */
export async function showCredit() {
  const credit = await currentCredit()
  creditButton.hidden = !credit
  creditCard.hidden = true
  if (!credit) return
  creditButton.querySelector('span').textContent = credit.name
  creditButton.classList.add('fresh')
  setTimeout(() => creditButton.classList.remove('fresh'), 4000)
  creditButton.onclick = () => {
    if (creditCard.hidden) fillCreditCard(credit)
    creditCard.hidden = !creditCard.hidden
  }
}
function fillCreditCard(credit) {
  const utm = '?utm_source=flit&utm_medium=referral'
  const actionLink = (iconName, label, href, downloadName) => {
    const link = h('a', { href, rel: 'noopener' }, icon(ICONS[iconName]), h('span', { textContent: label }))
    if (downloadName) link.download = downloadName
    else link.target = '_blank'
    return link
  }
  creditCard.replaceChildren(
    h('img', { className: 'shot', src: credit.thumb() ?? '', alt: '' }),
    h(
      'div',
      { className: 'meta' },
      h('strong', { textContent: credit.name }),
      h('span', { textContent: credit.user ? `@${credit.user} · ${credit.by}` : credit.by })
    ),
    credit.loc &&
      h('div', { className: 'loc', title: credit.loc }, icon(ICONS.pin), h('span', { textContent: credit.loc })),
    h(
      'div',
      { className: 'acts' },
      credit.user && actionLink('person', t('profile'), `https://unsplash.com/@${credit.user}${utm}`),
      credit.page && actionLink('open', t('photoPage'), credit.page + (credit.user ? utm : '')),
      credit.file() && actionLink('down', t('download'), credit.file(), credit.fileName)
    )
  )
}
document.addEventListener('click', event => {
  if (!eventTarget(event).closest('#credit, #credit-pop')) creditCard.hidden = true
})
