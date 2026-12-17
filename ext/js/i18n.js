// Strings come from _locales/*/messages.json. To add a language: add the folder and one entry in LANGS.
import { settings } from './store.js'
export const LANGS = { en: 'English', tr: 'Türkçe' }
/**
 * @returns {string} The chosen language, else the browser's if bundled, else "en".
 */
export const currentLang = () => {
  if (LANGS[settings.lang]) return settings.lang
  const uiLang = chrome.i18n.getUILanguage().split('-')[0]
  return LANGS[uiLang] ? uiLang : 'en'
}
let messages = {}, englishMessages = {}                                // English, used for any missing key
const loadMessages = langCode => fetch(`_locales/${langCode}/messages.json`).then(response => response.json()).catch(() => ({}))
/**
 * Looks up a string; English fills a missing key.
 * @param {string} key
 * @param {...*} args - Values for $1, $2, …
 * @returns {string}
 */
export const t = (key, ...args) => {
  let message = messages[key]?.message ?? englishMessages[key]?.message ?? key
  args.forEach((arg, index) => (message = message.replace('$' + (index + 1), () => arg)))   // a function, so "$&" in a folder name stays as typed
  return message
}
/**
 * Fills every data-i18n, data-i18n-title, data-i18n-ph and data-i18n-label element.
 * @param {ParentNode} [root=document]
 */
export function translate(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(element => (element.textContent = t(element.dataset.i18n)))
  root.querySelectorAll('[data-i18n-title]').forEach(element => element.setAttribute('aria-label', (element.title = t(element.dataset.i18nTitle))))
  root.querySelectorAll('[data-i18n-ph]').forEach(element => (element.placeholder = t(element.dataset.i18nPh)))
  root.querySelectorAll('[data-i18n-label]').forEach(element => element.setAttribute('aria-label', t(element.dataset.i18nLabel)))
}
let wantedLang
/**
 * Loads the current language's strings, translates the page and fires "flit:lang".
 * @returns {Promise<void>}
 */
export async function loadLang() {                      // the latest call wins; the same language again is a no-op
  const langCode = currentLang()
  if (langCode === wantedLang) return
  wantedLang = langCode
  const [loaded, english] = await Promise.all([loadMessages(langCode), langCode === 'en' ? null : loadMessages('en')])
  if (wantedLang !== langCode) return
  messages = loaded; englishMessages = english ?? loaded
  document.documentElement.lang = langCode
  translate()
  document.dispatchEvent(new Event('flit:lang'))
}
