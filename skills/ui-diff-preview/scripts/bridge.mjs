import fs from 'node:fs'
import path from 'node:path'
import { root } from './setup.mjs'
export const asset = (file) => fs.readFileSync(path.join(root, 'assets', file), 'utf8')
export const json = (obj) => JSON.stringify(obj).replaceAll('<', '\\u003c')
export function bridge(config, role, adapter, options) {
  const init = {
    ...config.bridge,
    role,
    session: config.session,
    theme: config.theme,
    parentOrigin: config.parentOrigin,
    initial: config.initial,
  }
  const shim = options.shim ? fs.readFileSync(options.shim, 'utf8') : ''
  return [
    '(()=>{',
    'const cfg=' + json(init) + ';',
    adapter.init?.(role) || '',
    shim,
    asset('annotations.js'),
    asset('bridge.js'),
    '})();',
  ].join('\n')
}
export function inject(html, script, after = '') {
  const tag = (s) => '<script>' + s.replace(/<\/script/gi, '<\\/script') + '</script>'
  const insert = tag(script)
  const doc = /<head(?:\s[^>]*)?>/i.test(html)
    ? html.replace(/<head(?:\s[^>]*)?>/i, (m) => m + insert)
    : /<html(?:\s[^>]*)?>/i.test(html)
      ? html.replace(/<html(?:\s[^>]*)?>/i, (m) => m + '<head>' + insert + '</head>')
      : html.replace(/^(\s*<!doctype[^>]*>)?/i, (m) => m + insert)
  if (!after) return doc
  return /<\/body>/i.test(doc)
    ? doc.replace(/<\/body>/i, () => tag(after) + '</body>')
    : doc + tag(after)
}
