// Every language has the same keys and placeholders, and every key the UI asks for exists.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')

const ext = path.join(__dirname, '..', 'ext')
const langs = fs.readdirSync(path.join(ext, '_locales'))
const readMessages = lang => JSON.parse(fs.readFileSync(path.join(ext, '_locales', lang, 'messages.json'), 'utf8'))
const en = readMessages('en')
const placeholders = message => (message.match(/\$\d/g) || []).sort().join()

for (const lang of langs) {
  test(`${lang}: same keys and placeholders as English`, () => {
    const messages = readMessages(lang)
    assert.deepStrictEqual(Object.keys(messages).sort(), Object.keys(en).sort())
    for (const key in en)
      assert.strictEqual(placeholders(messages[key].message), placeholders(en[key].message), `${lang}.${key}`)
    for (const key in messages) assert.ok(messages[key].message.trim(), `${lang}.${key} is empty`)
  })
}

test('every key used by the page and scripts exists', () => {
  const html = fs.readFileSync(path.join(ext, 'newtab.html'), 'utf8')
  const js = fs
    .readdirSync(path.join(ext, 'js'))
    .map(file => fs.readFileSync(path.join(ext, 'js', file), 'utf8'))
    .join('\n')
  const used = new Set([
    ...[...html.matchAll(/data-i18n(?:-title|-ph|-label)?="(\w+)"/g)].map(match => match[1]),
    ...[...js.matchAll(/\bt\('(\w+)'/g)].map(match => match[1])
  ])
  for (const key of used) assert.ok(en[key], `missing key: ${key}`)
})

test('LANGS lists exactly the bundled languages', () => {
  const source = fs.readFileSync(path.join(ext, 'js', 'i18n.js'), 'utf8')
  const listed = [...source.match(/LANGS = \{([^}]*)\}/)[1].matchAll(/(\w+):/g)].map(match => match[1])
  assert.deepStrictEqual(listed.sort(), langs.sort())
})

test('manifest strings resolve', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'))
  for (const value of [manifest.name, manifest.description]) assert.ok(en[value.replace(/^__MSG_|__$/g, '')], value)
})
