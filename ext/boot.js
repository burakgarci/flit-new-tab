// Runs in <head> before first paint: apply cached settings so the page never "jumps".
;(() => {
  const defaults = {
    theme: 'dark',
    density: 'normal',
    cols: 0,
    flow: 'col',
    align: 'top',
    addTile: false,
    icons: 'normal',
    caps: 'none',
    newTab: false,
    keys: true,
    lang: 'auto',
    credit: true,
    bg: { mode: 'image', image: 'abstract-aurora', gradient: 0, color: '#16181f', fit: 'cover', dim: 0.15, blur: 0 }
  }
  const gradients = [
    ['#0f2027', '#2c5364'],
    ['#232526', '#414345'],
    ['#2f0743', '#41295a'],
    ['#1e3c72', '#2a5298'],
    ['#3a1c71', '#d76d77'],
    ['#134e5e', '#71b280']
  ]
  const colors = ['#16181f', '#1f2a36', '#2b2238', '#1f2b24', '#34302a', '#e9e7e2']
  // Only known keys with valid values survive, so a broken cache, sync value or backup can't break the page.
  const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback)
  const numberIn = (value, min, max, fallback) =>
    typeof value === 'number' && value >= min && value <= max ? value : fallback
  const booleanOr = (value, fallback) => (typeof value === 'boolean' ? value : fallback)
  const clean = (settings, bg = settings.bg ?? {}, defaultBg = defaults.bg) => ({
    theme: oneOf(settings.theme, ['dark', 'light', 'system'], defaults.theme),
    density: oneOf(settings.density, ['compact', 'normal', 'wide'], defaults.density),
    cols: oneOf(settings.cols, [0, 2, 3, 4, 5, 6], defaults.cols),
    flow: oneOf(settings.flow, ['col', 'row'], defaults.flow),
    align: oneOf(settings.align, ['top', 'center', 'bottom'], defaults.align),
    icons: oneOf(settings.icons, ['normal', 'dim', 'mono'], defaults.icons),
    caps: oneOf(settings.caps, ['none', 'lower', 'upper'], defaults.caps),
    addTile: booleanOr(settings.addTile, defaults.addTile),
    newTab: booleanOr(settings.newTab, defaults.newTab),
    keys: booleanOr(settings.keys, defaults.keys),
    credit: booleanOr(settings.credit, defaults.credit),
    lang: /^(auto|[a-z]{2,3})$/.test(settings.lang) ? settings.lang : defaults.lang,
    bg: {
      mode: oneOf(bg.mode, ['image', 'gradient', 'color'], defaultBg.mode),
      image: /^[\w-]{1,64}$/.test(bg.image) ? bg.image : defaultBg.image,
      gradient: oneOf(
        bg.gradient,
        gradients.map((_, index) => index),
        defaultBg.gradient
      ),
      color: /^#[0-9a-f]{6}$/i.test(bg.color) ? bg.color : defaultBg.color,
      fit: oneOf(bg.fit, ['cover', 'contain', 'center'], defaultBg.fit),
      dim: numberIn(bg.dim, 0, 0.7, defaultBg.dim),
      blur: numberIn(bg.blur, 0, 24, defaultBg.blur)
    }
  })
  const objectOrEmpty = value => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})
  /**
   * Merges a settings patch into a base and keeps only known keys with valid values.
   * @param {object} base - Current or default settings.
   * @param {object} patch - Partial settings; `bg` is merged one level deep.
   * @returns {object} Clean, complete settings.
   */
  const merge = (base, patch) =>
    clean({
      ...objectOrEmpty(base),
      ...objectOrEmpty(patch),
      bg: { ...objectOrEmpty(objectOrEmpty(base).bg), ...objectOrEmpty(objectOrEmpty(patch).bg) }
    })
  let settings = null
  try {
    settings = JSON.parse(localStorage.getItem('flit:s'))
  } catch {}
  settings = merge(defaults, settings)
  const root = document.documentElement
  /**
   * Puts the settings that change looks on <html> as data attributes and CSS variables.
   * @param {object} settings
   */
  const apply = settings => {
    const light =
      settings.theme === 'light' || (settings.theme === 'system' && matchMedia('(prefers-color-scheme: light)').matches)
    Object.assign(root.dataset, {
      theme: light ? 'light' : 'dark',
      density: settings.density,
      cols: settings.cols,
      flow: settings.flow,
      align: settings.align,
      icons: settings.icons,
      caps: settings.caps,
      fit: settings.bg.fit
    })
    root.style.setProperty('--dim', settings.bg.dim)
    root.style.setProperty('--blur', settings.bg.blur + 'px')
    root.style.setProperty('--cols', settings.cols)
  }
  apply(settings)
  window.FLIT = { defaults, gradients, colors, settings, merge, apply }
})()
