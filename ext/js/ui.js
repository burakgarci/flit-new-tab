// Small DOM helpers shared by every module.
import { t } from './i18n.js'
/**
 * @param {string} selector
 * @returns {Element | null}
 */
export const $ = selector => document.querySelector(selector)
/**
 * @param {Event} event
 * @returns {Element} The event's target, or <body> when it isn't an element.
 */
export const eventTarget = event => (event.target instanceof Element ? event.target : document.body) // document-level events have no .closest
/**
 * Creates an element.
 * @param {string} tag
 * @param {object} [props] - Properties assigned to the element.
 * @param {...(Node | string | number | false | null | undefined)} children - Falsy ones (except 0) are skipped.
 * @returns {HTMLElement}
 */
export const h = (tag, props = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), props)
  element.append(...children.filter(child => child || child === 0)) // falsy children are skipped
  return element
}
/**
 * @param {string} pathData - SVG markup from ICONS.
 * @returns {SVGSVGElement} A 24×24 icon.
 */
export const icon = pathData => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.innerHTML = pathData
  return svg
}
export const ICONS = {
  person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  down: '<path d="M12 4v12M6 10l6 6 6-6M5 20h14"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  upload: '<path d="M12 16V4M6 10l6-6 6 6M5 20h14"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
}

// User actions: a failure says so instead of a silent console error.
/**
 * Runs a user action; a failure shows a toast.
 * @param {() => *} action
 * @returns {Promise<void>}
 */
export const runAction = action =>
  Promise.resolve()
    .then(action)
    .catch(() => toast(t('failed')))

// Settings live in a lazily loaded module: nothing of it is parsed until the first open.
/**
 * Opens the settings window, loading it on first use.
 * @param {string | null} [category] - Section to show; the last one if omitted.
 * @param {boolean} [toggle] - Close it instead if it is open.
 * @returns {Promise<void>}
 */
export const openSettings = (category, toggle) =>
  import('./panel.js').then(panel => (toggle ? panel.toggle(category) : panel.open(category)))

// Questions that need an answer (open many tabs, reset, replace the background) get a small alert; everything else is a toast.
/**
 * Asks a question in a small modal.
 * @param {string} text
 * @param {string} confirmLabel
 * @param {boolean} [danger] - Shows the confirm button in red.
 * @returns {Promise<boolean>} Whether the user confirmed; false while another question is open.
 */
export function ask(text, confirmLabel, danger) {
  const dialog = $('#ask'),
    confirmButton = dialog.querySelector('[value=ok]')
  if (dialog.open) return Promise.resolve(false) // one question at a time
  dialog.querySelector('p').textContent = text
  confirmButton.textContent = confirmLabel
  confirmButton.classList.toggle('danger', !!danger)
  dialog.returnValue = ''
  dialog.showModal()
  confirmButton.focus()
  return new Promise(resolve =>
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true })
  )
}

const toastEl = $('#toast')
let toastTimer,
  toastDuration = 0
const startToastTimer = () => {
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toastEl.hidden = true), toastDuration)
}
/**
 * Shows a short message, with an optional action button.
 * @param {string} message
 * @param {string} [actionLabel]
 * @param {() => *} [action]
 * @param {number} [duration=4500] - Milliseconds; hovering or focusing holds it.
 */
export function toast(message, actionLabel, action, duration = 4500) {
  const actionButton = toastEl.querySelector('button')
  toastEl.querySelector('span').textContent = message
  actionButton.hidden = !actionLabel
  actionButton.textContent = actionLabel ?? ''
  actionButton.onclick = () => {
    toastEl.hidden = true
    runAction(action)
  }
  toastEl.hidden = false
  toastDuration = duration
  startToastTimer()
}
;['pointerenter', 'focusin'].forEach(eventName => toastEl.addEventListener(eventName, () => clearTimeout(toastTimer))) // reading it or reaching "Undo" holds it
;['pointerleave', 'focusout'].forEach(eventName => toastEl.addEventListener(eventName, startToastTimer))

const menuEl = $('#menu')
let menuOpener = null
const hideMenu = returnFocus => {
  if (menuEl.hidden) return
  menuEl.hidden = true
  if (returnFocus) menuOpener?.focus?.()
}
/**
 * Opens the context menu at a point.
 * @param {number} x
 * @param {number} y
 * @param {Array<[string, () => *, string?] | null>} items - Label, action and class name; null is a divider.
 */
export function menu(x, y, items) {
  menuOpener = document.activeElement
  menuEl.replaceChildren(
    ...items.map(item => {
      if (!item) return h('hr')
      const [label, action, className] = item
      const button = h('button', {
        textContent: label,
        className: className ?? '',
        onclick: () => {
          hideMenu(true)
          runAction(action)
        }
      })
      button.setAttribute('role', 'menuitem')
      return button
    })
  )
  menuEl.hidden = false
  const rect = menuEl.getBoundingClientRect() // measured after it is visible
  menuEl.style.left = Math.min(x, innerWidth - rect.width - 8) + 'px'
  menuEl.style.top = Math.min(y, innerHeight - rect.height - 8) + 'px'
  menuEl.querySelector('button').focus()
}
menuEl.addEventListener('keydown', event => {
  // arrows move; Tab and Esc close and go back to the tile
  const buttons = [...menuEl.querySelectorAll('button')],
    focusedIndex = buttons.indexOf(document.activeElement)
  const nextIndex = { ArrowDown: focusedIndex + 1, ArrowUp: focusedIndex - 1, Home: 0, End: -1 }[event.key]
  if (nextIndex !== undefined) {
    event.preventDefault()
    buttons.at(nextIndex % buttons.length).focus()
  } else if (event.key === 'Tab') {
    event.preventDefault()
    hideMenu(true)
  }
})
document.addEventListener('click', event => {
  if (!eventTarget(event).closest('#menu')) hideMenu()
})
addEventListener('keydown', event => {
  if (event.key === 'Escape') hideMenu(true)
})
