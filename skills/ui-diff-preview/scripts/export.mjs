import path from 'node:path'
import fs from 'node:fs'
import { inside } from './source.mjs'
import { inject } from './bridge.mjs'

// Resolve assets relative to their declaring file. Never silently ship a server URL.
export async function inline(root, entry, script, after, load) {
  const html = load('parse5'),
    postcss = load('postcss'),
    values = load('postcss-value-parser')
  const mime = load('mime-types'),
    parseSrcset = load('parse-srcset')
  const base = 'https://preview.invalid/'
  const local = (url, owner) => {
    const resolved = new URL(url, new URL(owner, base))
    if (resolved.origin !== new URL(base).origin)
      throw Error('External resource requires serve: ' + resolved.hostname)
    const file = inside(root, decodeURIComponent(resolved.pathname.slice(1)))
    if (!file) throw Error('Missing offline asset: ' + resolved.pathname)
    return file
  }
  const name = (file) => '/' + path.relative(root, file).split(path.sep).join('/')
  const data = (url, owner) => {
    if (!url || url.startsWith('data:') || url.startsWith('#')) return url
    const file = local(url, owner)
    const hash = new URL(url, base).hash
    return (
      'data:' +
      (mime.lookup(file) || 'application/octet-stream') +
      ';base64,' +
      fs.readFileSync(file).toString('base64') +
      hash
    )
  }
  function css(text, owner, parents = []) {
    if (parents.includes(owner)) throw Error('Circular CSS imports')
    const tree = postcss.parse(text, { from: undefined })
    tree.walkDecls((decl) => {
      const parsed = values(decl.value)
      parsed.walk((n) => {
        if (n.type === 'function' && n.value.toLowerCase() === 'url') {
          const arg = n.nodes[0]
          if (arg) {
            arg.type = 'string'
            arg.quote = '"'
            arg.value = data(arg.value, owner)
          }
          return false
        }
      })
      decl.value = parsed.toString()
    })
    tree.walkAtRules('import', (rule) => {
      const parts = values(rule.params).nodes
      const url = parts[0].nodes?.[0]?.value || parts[0].value
      const file = local(url, owner)
      const imported = css(fs.readFileSync(file, 'utf8'), name(file), [...parents, owner])
      const media = values.stringify(parts.slice(1)).trim()
      rule.replaceWith(postcss.parse(media ? '@media ' + media + '{' + imported + '}' : imported).nodes)
    })
    return tree.toString().replace(/<\/style/gi, '<\\/style')
  }
  const entryPath = new URL(entry || '/', base)
  let index = entryPath.pathname
  if (index.endsWith('/')) index += 'index.html'
  const entryFile = local(index, '/')
  const doc = html.parse(fs.readFileSync(entryFile, 'utf8'))
  let head
  const text = (node) => node.childNodes?.map((n) => n.value).join('') || ''
  function set(node, value) {
    node.childNodes = [{ nodeName: '#text', value, parentNode: node }]
  }
  async function visit(node) {
    const attrs = Object.fromEntries((node.attrs || []).map((a) => [a.name, a.value]))
    const tag = node.tagName
    if (tag === 'head') head = node
    if (tag === 'base') throw Error('Explicit base URL requires a self-contained build or serve')
    if (
      tag === 'link' &&
      /^(modulepreload|preload|prefetch|manifest|preconnect|dns-prefetch)$/.test(attrs.rel)
    ) {
      node.parentNode.childNodes = node.parentNode.childNodes.filter((n) => n !== node)
      return
    }
    if (tag === 'link' && attrs.rel === 'stylesheet' && !attrs.href.startsWith('data:')) {
      const file = local(attrs.href, index)
      node.tagName = node.nodeName = 'style'
      node.attrs = node.attrs.filter((a) => ['media', 'nonce', 'title'].includes(a.name))
      set(node, css(fs.readFileSync(file, 'utf8'), name(file)))
    } else if (tag === 'style') set(node, css(text(node), index))
    if (tag === 'script' && !attrs.src?.startsWith('data:')) {
      if (attrs.type === 'module' && (attrs.src || /\bimport\s*[\s({*'"]/.test(text(node)))) {
        const file = attrs.src ? local(attrs.src, index) : entryFile
        const build = await load('esbuild').build({
          ...(attrs.src
            ? { entryPoints: [file] }
            : { stdin: { contents: text(node), resolveDir: path.dirname(file) } }),
          plugins: [
            {
              name: 'local-assets',
              setup(b) {
                b.onResolve({ filter: /./ }, (args) => {
                  if (args.kind === 'entry-point') return { path: file }
                  return { path: local(args.path, name(args.importer || entryFile)) }
                })
              },
            },
          ],
          write: false,
          bundle: true,
          format: 'esm',
          platform: 'browser',
          logLevel: 'silent',
          target: 'es2022',
          loader: { '.svg': 'dataurl', '.jpg': 'dataurl', '.png': 'dataurl', '.woff2': 'dataurl' },
        })
        if (build.outputFiles.length !== 1) throw Error('Prebundle modules and styles or use serve')
        set(node, build.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
        node.attrs = node.attrs.filter((a) => !['src', 'integrity', 'crossorigin'].includes(a.name))
      } else if (attrs.src) {
        // A data URL preserves defer and async ordering on classic scripts.
        node.attrs.find((a) => a.name === 'src').value = data(attrs.src, index)
      }
    }
    for (const a of node.attrs || []) {
      if (
        (['src', 'poster'].includes(a.name) && tag !== 'script') ||
        (a.name === 'href' && ['image', 'use', 'link'].includes(tag) && attrs.rel !== 'canonical')
      )
        a.value = data(a.value, index)
      if (a.name === 'srcset')
        a.value = parseSrcset(a.value)
          .map((x) => data(x.url, index) + (x.w ? ' ' + x.w + 'w' : x.d ? ' ' + x.d + 'x' : ''))
          .join(', ')
      if (a.name === 'style') a.value = css('x{' + a.value + '}', index).slice(2, -1)
    }
    for (const child of [...(node.childNodes || [])]) await visit(child)
    if (node.content) await visit(node.content)
  }
  await visit(doc)
  const baseNode = html.parseFragment('<base href="about:srcdoc">').childNodes[0]
  baseNode.parentNode = head
  head.childNodes.unshift(baseNode)
  const hash = entryPath.hash ? 'location.hash=' + JSON.stringify(entryPath.hash) + ';' : ''
  return inject(html.serialize(doc), hash + script, after)
}
