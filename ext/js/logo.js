// "FLIT" whose letters open into the slogan: Fast Links, Instant Tab / Favori Linkler, İlk Tıkta.
import { t } from './i18n.js'
const COLORS = ['#ff8a5b', '#ffd166', '#3ddc97', '#7aa2ff']
/**
 * Fills an element with the slogan's words, initials colored.
 * @param {Element} logoEl
 * @param {boolean} [open] - Show the full slogan instead of "FLIT".
 */
export function buildLogo(logoEl, open) {
  logoEl.replaceChildren(
    ...t('slogan')
      .split(' ')
      .map((word, index) => {
        const wordEl = document.createElement('span'),
          initial = document.createElement('b'),
          rest = document.createElement('i'),
          restText = document.createElement('span')
        wordEl.className = 'w'
        initial.style.setProperty('--c', COLORS[index % 4])
        initial.textContent = word[0] === 'İ' ? 'I' : word[0] // Turkish İ: the dot drops in while opening
        if (word[0] === 'İ') initial.className = 'dot'
        restText.textContent = word.slice(1)
        rest.append(restText)
        wordEl.append(initial, rest)
        return wordEl
      })
  )
  logoEl.classList.toggle('open', !!open)
}
/**
 * Closes the logo to "FLIT" (takes .7s), rests a moment, then opens it again.
 * @param {Element} logoEl
 * @param {number} [holdMs=1400]
 */
export function play(logoEl, holdMs = 1400) {
  logoEl.classList.remove('open')
  setTimeout(() => logoEl.classList.add('open'), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : holdMs)
}
