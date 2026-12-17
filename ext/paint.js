// Runs at the end of <body>, still before first paint: draw cached links and background.
;(() => {
  const FLIT = window.FLIT
  const faviconUrl = pageUrl =>
    chrome.runtime.getURL('/_favicon/') + '?pageUrl=' + encodeURIComponent(pageUrl) + '&size=32'
  const hostOf = url => {
    try {
      return new URL(url).hostname.replace(/^www\./, '')
    } catch {
      return url
    }
  }

  FLIT.SAFE_PROTOCOL = /^(https?|file|ftp|chrome|edge|brave|vivaldi|opera|about):$/i // never javascript:, data:, blob:
  /**
   * @param {string} url
   * @returns {boolean} Whether a tile may link to this address.
   */
  FLIT.isSafeUrl = url => {
    try {
      return FLIT.SAFE_PROTOCOL.test(new URL(url).protocol)
    } catch {
      return false
    }
  }
  /**
   * Builds the tile for one link.
   * @param {{ id: string, index: number, title: string, url: string }} link
   * @returns {HTMLAnchorElement}
   */
  FLIT.tile = link => {
    const tile = document.createElement('a')
    tile.className = 'tile g'
    tile.href = link.url
    tile.draggable = true
    tile.dataset.id = link.id
    tile.dataset.index = link.index
    if (FLIT.settings.newTab) tile.target = '_blank'
    const favicon = document.createElement('img')
    favicon.src = faviconUrl(link.url)
    favicon.alt = ''
    favicon.width = favicon.height = 16
    const label = document.createElement('span')
    label.textContent = link.title || hostOf(link.url)
    tile.append(favicon, label)
    return tile
  }
  /**
   * Replaces the tiles with these links.
   * @param {object[]} links - Links as FLIT.tile takes them.
   * @param {boolean} [folderKnown=true] - The folder exists, so an empty list shows a faint "+".
   */
  FLIT.render = (links, folderKnown = true) => {
    const nav = document.getElementById('links')
    nav.replaceChildren(...links.map(FLIT.tile))
    if (FLIT.settings.addTile || (folderKnown && !links.length)) {
      // an empty folder shows one faint "+"
      const addButton = document.createElement('button')
      addButton.className = links.length ? 'tile g add' : 'tile g add ghost'
      addButton.id = 'add-tile'
      addButton.textContent = '+'
      if (FLIT.addLabel) addButton.title = addButton.ariaLabel = FLIT.addLabel
      nav.append(addButton)
    }
  }

  /**
   * Paints the background the settings ask for.
   * @param {object} settings
   * @param {string} [imageSrc] - Object URL of a stored image (your own or Bing's); bundled wallpapers need none.
   */
  FLIT.paintBackground = (settings, imageSrc) => {
    const bgLayer = document.getElementById('bg'),
      img = document.getElementById('bg-img'),
      fill = document.getElementById('bg-fill')
    const bg = settings.bg
    bgLayer.style.background =
      bg.mode === 'gradient'
        ? `linear-gradient(135deg, ${FLIT.gradients[bg.gradient]?.[0]}, ${FLIT.gradients[bg.gradient]?.[1]})`
        : bg.mode === 'color'
          ? bg.color
          : ''
    if (bg.mode !== 'image') {
      img.removeAttribute('srcset')
      img.removeAttribute('src')
      fill.removeAttribute('src')
      img.classList.remove('on')
      return
    }
    if (!imageSrc && /^(custom|bing)$/.test(bg.image)) return // custom / bing come from IndexedDB (bg.js)
    const wallpaperUrl = `wallpapers/${bg.image}.webp`
    if (img.getAttribute('src') === (imageSrc ?? wallpaperUrl)) return
    img.classList.remove('on')
    img.onload = () => img.classList.add('on')
    if (imageSrc) {
      img.removeAttribute('srcset')
      fill.src = imageSrc
    } else {
      // a 2560px copy unless the screen needs more; the blurred fill needs no detail
      img.srcset = `wallpapers/2560/${bg.image}.webp 2560w, ${wallpaperUrl} 3840w`
      fill.src = `wallpapers/thumbs/${bg.image}.webp`
    }
    img.src = imageSrc ?? wallpaperUrl
  }

  let cachedLinks = null
  try {
    cachedLinks = JSON.parse(localStorage.getItem('flit:links'))
  } catch {}
  FLIT.cachedLinks = Array.isArray(cachedLinks) ? cachedLinks.filter(link => link && FLIT.isSafeUrl(link.url)) : []
  FLIT.render(FLIT.cachedLinks, Array.isArray(cachedLinks))
  FLIT.paintBackground(FLIT.settings)
})()
