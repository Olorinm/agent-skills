#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { spawn } from 'node:child_process'
import { runtime } from './setup.mjs'
import { resolveSources, lifecycle, host, staticHandler } from './source.mjs'
import { bridge, inject } from './bridge.mjs'
import { inline } from './export.mjs'
import { capture, ready, validate, observe, roleSelector, sanitize } from './capture.mjs'
import { report } from './report.mjs'

const strings =
  'repo before after cwd install-cmd build-cmd start-cmd dist path spec adapter shim theme lang annotate notes variants after-script out port shot mode title width height ready timeout startup-timeout compare initial'.split(
    ' ',
  )
for (const side of ['before', 'after'])
  for (const key of [
    'url',
    'label',
    'cwd',
    'install-cmd',
    'build-cmd',
    'start-cmd',
    'dist',
    'path',
    'prebuilt',
  ])
    strings.push(side + '-' + key)
const flags = 'single open annotate-open help separate'.split(' ')
const defs = Object.fromEntries(
  [...strings, ...flags].map((k) => [
    k,
    { type: flags.includes(k) ? 'boolean' : 'string', ...(k === 'help' ? { short: 'h' } : {}) },
  ]),
)
const read = (file) => fs.readFileSync(file, 'utf8')
const json = (file) => JSON.parse(read(file))
const save = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, value)
}

function buildConfig(o, a, spec) {
  const annotations = o.annotate ? json(o.annotate) : spec.annotations || []
  if (!Array.isArray(annotations)) throw Error('Expected an annotation array')
  return {
    session: randomUUID(),
    title: o.title || spec.title || 'UI comparison',
    lang: o.lang || 'en-US',
    theme: o.theme || 'light',
    mode: o.single ? 'after' : o.mode || 'split',
    annotateOpen: !!o['annotate-open'],
    bridge: { ready: o.ready || a.ready, themeConfig: a.theme, sync: a.sync },
    scenes: a.scenes,
    initial: o.initial || a.initial,
    notes: o.notes && fs.existsSync(o.notes) ? read(o.notes) : o.notes,
    variants: o.variants ? [json(o.variants)].flat() : [],
    annotations: annotations.map((x) => a.annotation?.(x) ?? x),
  }
}
function printResult(model, file) {
  const rows = []
  for (const [side, items] of Object.entries(model.captures))
    for (const [id, result] of Object.entries(items)) {
      rows.push({
        side,
        id,
        status: result.status,
        note: result.note,
        themes: Object.keys(result.themes || {}),
      })
    }
  if (file) save(file, JSON.stringify(rows, null, 2) + '\n')
  console.log(
    'Coverage',
    ...['captured', 'absent', 'failed'].map((s) => s + '=' + rows.filter((r) => r.status === s).length),
  )
}
export async function manage(context, model, scripts, a) {
  for (const [r, s] of Object.entries(model.sides)) {
    if (s.doc || s.blocked) continue
    await a.setup?.({ context, role: r, url: s.url, interactive: true, theme: model.config.theme })
    if (s.injected) continue
    await context.addInitScript({
      content:
        'if(parent===top && self!==top && window.name==="preview-' +
        r +
        '" && location.origin===' +
        JSON.stringify(new URL(s.url).origin) +
        '){' +
        scripts[r] +
        '\n}',
    })
  }
}
async function verify(browser, model, url, scripts, a, o, probe = false) {
  const offline = url.startsWith('file:')
  const context = await browser.newContext({
    viewport: { width: 1680, height: 980 },
    deviceScaleFactor: 2,
    offline,
    colorScheme: null,
  })
  try {
    context.setDefaultTimeout(Number(o.timeout || 12000))
    if (!offline) await manage(context, model, scripts, a)
    const page = await context.newPage(),
      errors = []
    observe(page, errors, offline)
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    if (model.sections.length) {
      await page.evaluate(() =>
        Promise.all(
          [...document.images].filter((i) => i.hasAttribute('data-id')).map((i) => i.decode()),
        ),
      )
      if (o.shot && !probe) await page.screenshot({ path: o.shot })
      await page.locator('[data-view="interactive"]').click()
    }
    if (Object.keys(model.sides).length > 1) await page.locator('#mode [data-mode=split]').click()
    for (const [r, s] of Object.entries(model.sides)) {
      if (s.blocked) continue
      const el = await page.waitForSelector(roleSelector(r))
      const frame = await el.contentFrame()
      try {
        await page.waitForSelector(roleSelector(r) + '[data-ready]')
        await ready(frame, model.config, model.config.theme)
      } catch (err) {
        if (
          probe &&
          (!frame ||
            frame.url().startsWith('chrome-error:') ||
            errors.some((e) => /refused to (display|frame)|frame-ancestors/i.test(e)))
        ) {
          s.blocked = true
          console.warn(r, 'Embedding blocked. Overview and standalone page available.')
          continue
        }
        throw Error(r + ' pane: ' + err.message)
      }
    }
    if (!probe && !model.sections.length && o.shot) {
      if (Object.keys(model.sides).length > 1)
        await page.locator('#mode [data-mode=' + model.config.mode + ']').click()
      await page.screenshot({ path: o.shot })
    }
    if (errors.length && !Object.values(model.sides).some((s) => s.blocked))
      throw Error([...new Set(errors)].map(sanitize).join('\n'))
  } finally {
    await context.close()
  }
}

async function finish(browser, model, o, a, scripts, priorFailures = []) {
  const out = path.resolve(o.out || 'preview.html')
  const suffix = randomUUID() + '.html'
  const tmp = out + '.' + suffix
  const coverage = out + '.coverage.json'
  try {
    printResult(model, coverage)
    if (priorFailures.length) throw Error(priorFailures.join('\n'))
    save(tmp, report({ ...model, separate: undefined }))
    await verify(browser, model, pathToFileURL(tmp).href, scripts, a, o)
    if (model.sections.length) {
      const result = await capture(browser, model, o, a, scripts, tmp)
      if (result.failures.length) {
        model.captures = result.captures
        printResult(model, coverage)
        throw Error('Offline replay failed\n' + result.failures.join('\n'))
      }
    }
    if (model.separate) {
      const sides = Object.fromEntries(
        Object.entries(model.sides).map(([r, { label }]) => [r, { label }]),
      )
      save(tmp, report({ ...model, sides }))
      const page = await browser.newPage({ offline: true })
      try {
        await page.goto(pathToFileURL(tmp).href)
        await page.evaluate(() =>
          Promise.all(
            [...document.images].filter((img) => img.hasAttribute('data-id')).map((img) => img.decode()),
          ),
        )
        await page.locator('[data-view="interactive"]').waitFor()
      } finally {
        await page.close()
      }
    }
    fs.renameSync(tmp, out)
    console.log('Offline replay passed:', out)
    if (o.open) {
      const cmd =
        process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open'
      spawn(cmd, [out], { detached: true, stdio: 'ignore' }).unref()
    }
  } finally {
    fs.rmSync(tmp, { force: true })
  }
}
async function gallery(o, spec, browser) {
  const file = path.resolve(o.compare)
  const m = read(file).match(/<script type="application\/json" id="model">([\s\S]+?)<\/script>/)
  if (!m) throw Error('Expected an offline preview generated by this runtime')
  if (path.resolve(o.out) === file && o.separate) throw Error('Use a distinct gallery path')
  const model = JSON.parse(m[1])
  model.sections = spec.sections
  model.config.title = o.title || spec.title || model.config.title
  for (const [r, s] of Object.entries(model.sides))
    s.label = o[r + '-label'] || spec[r + 'Label'] || s.label
  const result = await capture(browser, model, o, {}, null, file)
  model.captures = result.captures
  if (o.separate)
    model.separate = path
      .relative(path.dirname(path.resolve(o.out)), file)
      .split(path.sep)
      .map(encodeURIComponent)
      .join('/')
  await finish(browser, model, o, {}, null, result.failures)
}
export async function main(args = process.argv.slice(2), defaults = {}, extensions = {}) {
  const options = { ...defs, ...extensions }
  const cmd = args[0]
  if (!cmd || ['-h', '--help'].includes(cmd) || args.includes('--help') || args.includes('-h')) {
    console.log(
      'preview.mjs setup | doctor | serve | export | gallery\nOptions: ' +
        Object.keys(options)
          .map((k) => '--' + k)
          .join(' '),
    )
    return
  }
  if (['doctor', 'setup'].includes(cmd)) {
    await runtime(cmd)
    return
  }
  if (!['gallery', 'serve', 'export'].includes(cmd)) throw Error('Unknown command ' + cmd)
  const o = { ...defaults, ...parseArgs({ args: args.slice(1), options }).values }
  if (o.mode && !['split', 'before', 'after'].includes(o.mode)) throw Error('Invalid --mode')
  if (o.theme && !['light', 'dark'].includes(o.theme)) throw Error('Invalid --theme')
  for (const name of ['timeout', 'startup-timeout', 'width', 'height'])
    if (o[name] !== undefined && (!Number.isSafeInteger(Number(o[name])) || Number(o[name]) <= 0))
      throw Error('Use a positive integer for --' + name)
  if (cmd === 'gallery' && (!o.compare || !o.out || !o.spec))
    throw Error('Use --compare, --out and --spec')
  if (!!o['before-url'] !== !!o['after-url'] && !o.single) throw Error('Supply both URLs')
  const spec = o.spec
    ? json(o.spec)
    : {
        sections: [
          { title: 'Page', items: [{ id: 'viewport', selector: ':viewport', title: 'Viewport' }] },
        ],
      }
  validate(spec)
  const mod = o.adapter ? (await import(pathToFileURL(path.resolve(o.adapter)).href)).default : {}
  const a = typeof mod === 'function' ? await mod(o) : mod
  const config = buildConfig(o, a, spec)
  const live = cmd === 'serve',
    headed = !!(live && o.open)
  const { chromium, load, channel } = await runtime('auto', headed)
  const life = lifecycle(),
    sources = lifecycle()
  life.dispose(sources.close)
  const quit = async () => {
    await life.close()
    process.exit(process.exitCode || 0)
  }
  process.once('SIGINT', quit)
  process.once('SIGTERM', quit)
  if (live && process.connected) process.once('disconnect', quit)
  let running = false
  try {
    const browser = await chromium.launch({ channel, headless: !headed })
    life.dispose(() => browser.close())
    if (cmd === 'gallery') return await gallery(o, spec, browser)
    const resolved = await resolveSources(o, a, sources)
    const model = {
      config,
      sides: {},
      sections: !o.spec && a.interactiveOnly ? [] : spec.sections,
      captures: {},
    }
    let shell
    if (live) {
      shell = await host((req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(report(model))
      }, o.port || 0)
      life.dispose(shell.close)
      config.parentOrigin = new URL(shell.url).origin
    }
    const scripts = {},
      after = o['after-script'] ? read(o['after-script']) : ''
    for (const [r, s] of Object.entries(resolved)) {
      const code = (scripts[r] = bridge(config, r, a, o))
      if (s.dist) {
        const server = await host(
          staticHandler(s.dist, load, (h) =>
            inject(h, a.refresh ? bridge(config, r, a, o) : code, r === 'after' ? after : ''),
          ),
        )
        sources.dispose(server.close)
        s.url = server.url
      }
      model.sides[r] = {
        label: o[r + '-label'] || spec[r + 'Label'] || s.label,
        url: new URL(o[r + '-path'] || o.path || '', s.url).href,
        injected: !!s.dist,
      }
    }
    const result = await capture(browser, model, o, a, scripts)
    model.captures = result.captures
    if (live) {
      printResult(model, o.out ? o.out + '.coverage.json' : null)
      if (result.failures.length) throw Error(result.failures.join('\n'))
      await verify(browser, model, shell.url, scripts, a, o, true)
      if (o.shot) await verify(browser, model, shell.url, scripts, a, o)
      if (headed) {
        const context = await browser.newContext({ viewport: null, colorScheme: null })
        await manage(context, model, scripts, a)
        const page = await context.newPage()
        await page.goto(shell.url)
        page.once('close', quit)
      } else await browser.close()
      console.log('Preview ready: ' + shell.url)
      running = true
      return
    }
    if (model.sections.length) printResult(model, (o.out || 'preview.html') + '.coverage.json')
    if (result.failures.length) throw Error(result.failures.join('\n'))
    for (const [r, s] of Object.entries(resolved)) {
      if (!s.dist) throw Error('A live URL needs serve. Supply a local build for offline export.')
      model.sides[r] = {
        label: model.sides[r].label,
        doc: await inline(
          s.dist,
          o[r + '-path'] || o.path || '/',
          scripts[r],
          r === 'after' ? after : '',
          load,
        ),
      }
    }
    await sources.close()
    await finish(browser, model, o, a, scripts)
  } finally {
    if (!running) {
      process.off('SIGINT', quit)
      process.off('SIGTERM', quit)
      process.off('disconnect', quit)
      await life.close()
    }
  }
}
export function fail(e) {
  console.error(e.message.split('\n').map(sanitize).join('\n'))
  if (process.argv.includes('export')) console.error('Use serve for projects requiring live resources.')
  process.exitCode = 1
}
if (process.argv[1] && pathToFileURL(fs.realpathSync(process.argv[1])).href === import.meta.url)
  main().catch(fail)
