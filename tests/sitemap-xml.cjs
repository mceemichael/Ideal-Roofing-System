const fs = require('node:fs')
const ts = require('typescript')
const assert = require('node:assert/strict')
const sax = require('sax')
const { resolveRouteData } = require('next/dist/build/webpack/loaders/metadata/resolve-route-data.js')
const source = fs.readFileSync('src/lib/sitemap-xml.ts', 'utf8')
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const mod = { exports: {} }
new Function('exports', 'module', js)(mod.exports, mod)
const escape = mod.exports.escapeSitemapXmlText
const raw = 'https://cdn.sanity.io/test.jpg?w=1600&fit=max&auto=format'
const title = `Roof & wall <flashing> "test" 'quote'`
const xml = resolveRouteData([{url: 'https://idealroofingsystem.com/', images: [escape(raw)], videos: [{ title: escape(title), description: escape(title), thumbnail_loc: escape(raw), content_loc: escape('https://example.com/video?a=1&b=2') }]}], 'sitemap')
const values = []
const parser = sax.parser(true)
parser.ontext = text => values.push(text)
parser.write(xml).close()
assert(values.includes(raw))
assert(values.includes(title))
assert(!xml.includes('&amp;amp;'))
assert.throws(() => sax.parser(true).write(resolveRouteData([{url: 'https://idealroofingsystem.com/', images: [raw]}], 'sitemap')).close())
console.log('PASS: malformed sitemap regression, exact URL/text round trip, no double escaping')
