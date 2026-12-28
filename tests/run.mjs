import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { runtime, root } from '../skills/ui-diff-preview/scripts/setup.mjs'
import { host, staticHandler } from '../skills/ui-diff-preview/scripts/source.mjs'
import { manage } from '../skills/ui-diff-preview/scripts/preview.mjs'
import { bridge } from '../skills/ui-diff-preview/scripts/bridge.mjs'

const tests = fileURLToPath(new URL('.', import.meta.url))
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-suite-'))
const example = path.join(root, 'examples')
const cli = path.join(root, 'scripts', 'preview.mjs')
const dir = (name) => path.join(work, 'fixtures', name)
const spec = ['--spec', path.join(example, 'shots.json')]
const deps = process.env.PREVIEW_TEST_DEPS || path.join(tests, 'node_modules')
fs.cpSync(path.join(tests, 'fixtures'), dir(''), { recursive: true })
fs.symlinkSync(deps, path.join(work, 'node_modules'), 'junction')
const { chromium, load, channel } = await runtime()
const browser = await chromium.launch({ channel })
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: '1',
  STORYBOOK_DISABLE_TELEMETRY: '1',
  PATH: path.join(deps, '.bin') + path.delimiter + process.env.PATH,
}
const run = (cwd, cmd, ...args) =>
  execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const git = (...args) => run(dir('static'), 'git', ...args)
const write = (file, data) => fs.writeFileSync(file, data)
const read = (file) => fs.readFileSync(file, 'utf8')
function start(...args) {
  const child = spawn(process.execPath, [cli, ...args], {
    cwd: work,
    env,
    stdio:
      process.platform === 'win32' && args[0] === 'serve' ? ['ignore', 'pipe', 'pipe', 'ipc'] : 'pipe',
  })
  let text = ''
  const ready = new Promise((resolve, reject) => {
    child.stdout.on('data', (chunk) => {
      text += chunk
      const url = text.match(/Preview ready: (\S+)/)
      if (url) resolve(url[1])
    })
    child.stderr.on('data', (chunk) => (text += chunk))
    child.on('error', reject)
    child.on('exit', (code) => resolve(null))
  })
  const done = once(child, 'close').then(([code]) => ({ code, text }))
  return { child, ready, done }
}
async function serve(args, check) {
  const proc = start('serve', ...args)
  try {
    const url = await proc.ready
    if (!url) throw Error((await proc.done).text)
    await check(url)
  } finally {
    if (proc.child.connected) proc.child.disconnect()
    else proc.child.kill('SIGTERM')
    await proc.done
  }
}
const pair = (p) => ['--before-prebuilt', p, '--after-prebuilt', p]
async function smoke(
  url,
  { managed = false, expected = 'button', blocked = false, theme = false } = {},
) {
  const context = await browser.newContext({ colorScheme: null, offline: url.startsWith('file:') })
  context.setDefaultTimeout(7000)
  try {
    if (managed) {
      const html = await (await fetch(url)).text()
      const m = JSON.parse(html.match(/id="model">([\s\S]*?)<\/script>/)[1])
      const scripts = Object.fromEntries(
        Object.keys(m.sides).map((r) => [r, bridge(m.config, r, {}, {})]),
      )
      await manage(context, m, scripts, {})
    }
    const page = await context.newPage()
    await page.goto(url)
    const slots = await page.locator('figure').count()
    assert.ok(slots >= 2)
    const rows = await page.evaluate(
      () => JSON.parse(document.querySelector('#model').textContent).captures,
    )
    for (const side of Object.values(rows))
      for (const item of Object.values(side)) {
        assert.equal(item.status, 'captured')
        for (const t of ['light', 'dark'])
          assert.ok(item.themes[t].width > 10 && item.themes[t].src.startsWith('data:image/png;base64,'))
        if (theme) assert.notEqual(item.themes.light.src, item.themes.dark.src)
      }
    await page.locator('[data-view="interactive"]').click()
    if (blocked) {
      assert.equal(await page.locator('iframe').count(), 0)
      assert.equal(await page.locator('a[target=_blank]').count(), 2)
      return
    }
    const [before, after] = await Promise.all(
      ['Before', 'After'].map(async (s) =>
        (await page.waitForSelector('#frame' + s + '[data-ready]')).contentFrame(),
      ),
    )
    for (const frame of [before, after]) await frame.waitForSelector(expected)
    await page.locator('#theme [data-theme=dark]').click()
    await after.waitForFunction(() => window.__uiDiffTheme === 'dark')
    if (theme) {
      await after.waitForFunction(() => matchMedia('(prefers-color-scheme: dark)').matches)
      await before.locator('button').click()
      await after.waitForSelector('section')
      await page.keyboard.press('a')
      await after.waitForSelector('.ud-anno-box')
      await after.locator('input').fill('Example')
      await page.keyboard.press('a')
      assert.equal(await after.locator('.ud-anno-box').count(), 1)
      await page.locator('#changesBtn').click()
      await after.waitForSelector('.ud-anno-box', { state: 'detached' })
    }
  } finally {
    await context.close()
  }
}
async function exported(name, args, check = {}) {
  const out = path.join(work, name + '.html')
  const { code, text } = await start('export', ...args, '--out', out).done
  assert.equal(code, 0, text)
  assert.match(text, /Offline replay passed/)
  await smoke(pathToFileURL(out).href, check)
  console.log('PASS offline', name)
}
async function error(name, args, pattern) {
  const out = path.join(work, name + '.html')
  const { code, text } = await start('export', ...args, '--out', out).done
  assert.notEqual(code, 0, text)
  assert.match(text, pattern)
  assert.ok(!fs.existsSync(out))
  console.log('PASS rejection', name)
}
const adapter = ['--adapter', path.join(example, 'adapter.mjs')]
async function core() {
  await exported('static', [...pair(dir('static')), ...spec, ...adapter], { theme: true })
  const compare = path.join(work, 'static.html')
  const out = path.join(work, 'separate.html')
  const gallery = await start('gallery', '--compare', compare, ...spec, '--out', out, '--separate').done
  assert.equal(gallery.code, 0, gallery.text)
  const context = await browser.newContext({ offline: true })
  try {
    const page = await context.newPage()
    await page.goto(pathToFileURL(out).href)
    const next = context.waitForEvent('page')
    await page.locator('[data-view=interactive]').click()
    assert.equal((await next).url(), pathToFileURL(compare).href)
    console.log('PASS separate gallery')
  } finally {
    await context.close()
  }
  await exported('backend', [
    ...pair(dir('backend')),
    ...spec,
    '--adapter',
    dir('backend/adapter.mjs'),
    '--shim',
    path.join(example, 'mock.js'),
  ])
  const a = await host(staticHandler(dir('static'), load)),
    b = await host(staticHandler(dir('static'), load))
  try {
    await serve(['--before-url', a.url, '--after-url', b.url, ...adapter, ...spec], (url) =>
      smoke(url, { managed: true, theme: true }),
    )
    console.log('PASS managed URLs')
  } finally {
    await a.close()
    await b.close()
  }
}
async function gitTest() {
  git('init', '-q')
  git('add', '.')
  git('-c', 'user.name=Example', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base')
  const args = [
    '--repo',
    dir('static'),
    '--before',
    'HEAD',
    '--after',
    'worktree',
    '--build-cmd',
    'node build.cjs',
    '--dist',
    'dist',
    ...spec,
  ]
  const build = dir('static/build.cjs')
  const src =
    "require('node:fs').cpSync('icons','dist/icons',{recursive:true});for(const p of ['index.html','base.css','app.js'])require('node:fs').copyFileSync(p,'dist/'+p)"
  write(build, src)
  git('add', '.')
  git('-c', 'user.name=Example', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'setup')
  write(
    dir('static/index.html'),
    read(dir('static/index.html')).replace('Design review', 'Edited title'),
  )
  write(dir('static/untracked.txt'), 'test')
  write(build, src + ";require('node:fs').readFileSync('untracked.txt')")
  const original = git('status', '--porcelain'),
    wts = git('worktree', 'list')
  await exported('worktree', args)
  const html = read(path.join(work, 'worktree.html'))
  const model = JSON.parse(html.match(/id="model">([\s\S]*?)<\/script>/)[1])
  assert.ok(
    !model.sides.before.doc.includes('Edited title') && model.sides.after.doc.includes('Edited title'),
  )
  await error(
    'incompatible-install',
    [...args, '--after-install-cmd', 'node -e "process.exit(2)"'],
    /Command failed/,
  )
  await error('build-failure', [...args, '--build-cmd', 'node -e "process.exit(3)"'], /Command failed/)
  await error('outside-checkout', [...args, '--cwd', work], /inside the temporary checkout/)
  await error(
    'startup-timeout',
    [...args, '--start-cmd', 'node -e "setInterval(()=>{},1000)"', '--startup-timeout', '500'],
    /startup timed out/,
  )
  const proc = start('serve', ...args)
  assert.ok(await proc.ready)
  if (proc.child.connected) proc.child.disconnect()
  else proc.child.kill('SIGTERM')
  await proc.done
  assert.equal(git('worktree', 'list'), wts)
  assert.equal(git('status', '--porcelain'), original)
  console.log('PASS checkout cleanup on success, failure, interruption')
}
async function negative() {
  for (const [name, header] of [
    ['xfo', { 'X-Frame-Options': 'DENY' }],
    ['csp', { 'Content-Security-Policy': "frame-ancestors 'none'" }],
  ]) {
    const s = await host((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html', ...header })
      res.end('<main>Blocked</main>')
    })
    try {
      await serve(['--before-url', s.url, '--after-url', s.url, '--timeout', '4500'], (url) =>
        smoke(url, { blocked: true }),
      )
    } finally {
      await s.close()
    }
    console.log('PASS blocked', name)
  }
  const fail = dir('failure')
  fs.mkdirSync(fail)
  const base = [...pair(fail), '--timeout', '2200']
  for (const [name, markup, pattern] of [
    [
      'external-font',
      '<style>@font-face{font-family:test;src:url(https://assets.invalid/sample.woff2)}</style>',
      /External resource/,
    ],
    ['missing-image', '<img src="missing.png">', /404|failed|error/i],
    [
      'lazy-chunk',
      '<script>if(location.protocol==="about:")import("./lazy.js")</script>',
      /error|replay/i,
    ],
  ]) {
    write(path.join(fail, 'index.html'), '<!doctype html><head>' + markup + '</head><body>Test</body>')
    await error(name, base, pattern)
  }
  write(path.join(fail, 'index.html'), '<main>OK</main>')
  await error('selector', [...base, ...spec], /Timeout/)
  const coverage = JSON.parse(read(path.join(work, 'selector.html.coverage.json')))
  assert.ok(coverage.some((r) => r.status === 'failed'))
  write(path.join(work, 'theme.mjs'), "export default {theme:{type:'custom'}}")
  write(path.join(work, 'theme.js'), "window.uiDiff={verifyTheme:t=>t==='light'}")
  await error('theme', [...base, '--adapter', 'theme.mjs', '--shim', 'theme.js'], /Timeout/)
  write(
    path.join(fail, 'index.html'),
    '<main>OK</main><script>setInterval(()=>document.title=Date.now(),100)</script>',
  )
  const s = await host((req, res) => {
    if (req.url === '/live') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' })
      res.write('data: ok\n\n')
      return
    }
    res.setHeader('Content-Type', 'text/html')
    res.end('<main><button>Ready</button></main><script>new EventSource("/live")</script>')
  })
  try {
    await serve(['--before-url', s.url, '--after-url', s.url, '--ready', 'main'], (url) =>
      smoke(url, { managed: true }),
    )
    await assert.rejects(
      serve([...pair(fail), '--port', new URL(s.url).port], () => {}),
      /EADDRINUSE/,
    )
  } finally {
    await s.close()
  }
  console.log('PASS persistent connection and port conflict')
}
async function frameworks() {
  const build = (cwd, bin, ...args) => run(dir(cwd), process.execPath, path.join(deps, bin), ...args)
  for (const name of ['react', 'vue']) {
    build(name, 'vite/bin/vite.js', 'build')
    await exported(name, [
      ...pair(dir(name + '/dist')),
      ...spec,
      ...(name === 'vue' ? ['--adapter', dir('vue/adapter.mjs')] : []),
    ])
  }
  write(dir('storybook/package.json'), '{"private":true,"type":"module"}')
  build('storybook', 'storybook/dist/bin/dispatcher.js', 'build', '-o', 'dist', '--quiet')
  await serve(
    [
      ...pair(dir('storybook/dist')),
      '--path',
      '/iframe.html?id=card--primary&viewMode=story',
      '--ready',
      'main button',
    ],
    (url) => smoke(url, { expected: 'main button' }),
  )
  console.log('PASS Storybook')
  const next = 'next/dist/bin/next'
  fs.cpSync(dir('next'), dir('ssg'), { recursive: true })
  write(
    dir('ssg/next.config.mjs'),
    read(dir('ssg/next.config.mjs')).replace('devIndicators:', "output:'export',devIndicators:"),
  )
  write(
    dir('ssg/pages/index.jsx'),
    read(dir('ssg/pages/index.jsx'))
      .replace('getServerSideProps', 'getStaticProps')
      .replace('Request rendered', 'Static rendered'),
  )
  build('ssg', next, 'build', '--webpack')
  await serve([...pair(dir('ssg/out')), ...spec], (url) =>
    smoke(url, { expected: 'h1:text("Static rendered")' }),
  )
  console.log('PASS Next static')
  build('next', next, 'build', '--webpack')
  const install = path.join(work, 'link.cjs')
  write(
    install,
    "require('node:fs').symlinkSync(" + JSON.stringify(deps) + ",'node_modules','junction')",
  )
  await serve(
    [
      '--before',
      dir('next'),
      '--after',
      dir('next'),
      '--install-cmd',
      'node "' + install + '"',
      '--start-cmd',
      'next start -H 127.0.0.1 -p {port}',
      ...spec,
    ],
    (url) => smoke(url, { managed: true, expected: 'h1:text("Request rendered")' }),
  )
  console.log('PASS Next SSR')
}
try {
  for (const fn of [core, gitTest, negative, frameworks])
    if (process.argv.length < 3 || process.argv.includes(fn.name)) await fn()
} finally {
  await browser.close()
  fs.rmSync(work, { recursive: true, force: true })
}
