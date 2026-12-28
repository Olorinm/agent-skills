import { pathToFileURL } from 'node:url'

export const roleSelector = (r) => '#frame' + (r === 'before' ? 'Before' : 'After')
export function validate(spec) {
  const ids = new Set()
  for (const section of spec.sections)
    for (const item of section.items) {
      if (!item.id || typeof item.id !== 'string' || ids.has(item.id))
        throw Error('Missing or duplicate shot id')
      ids.add(item.id)
      if (selector(item, 'before') === null && selector(item, 'after') === null)
        throw Error('Both sides absent: ' + item.id)
      for (const r of ['before', 'after'])
        if (selector(item, r) === undefined) throw Error('Missing ' + r + ' selector: ' + item.id)
    }
  if (!ids.size) throw Error('No shots declared')
}
const selector = (item, r) =>
  Object.hasOwn(item, r + 'Selector') ? item[r + 'Selector'] : item.selector
function locate(frame, sel) {
  if (typeof sel === 'string') return frame.locator(sel).first()
  return frame.locator(sel.selector).nth(sel.nth || 0)
}
async function actions(frame, steps = []) {
  for (const a of steps) {
    const nth = a.nth || 0
    if (a.clickOptional) {
      const l = frame.locator(a.clickOptional).nth(nth)
      if (await l.isVisible()) await l.click()
    } else if (a.click) await frame.locator(a.click).nth(nth).click()
    else if (a.clickText)
      await frame
        .getByText(a.clickText, { exact: a.exact ?? false })
        .nth(nth)
        .click()
    else if (a.clickRoleButton)
      await frame
        .getByRole('button', { name: a.clickRoleButton, exact: a.exact ?? true })
        .nth(nth)
        .click()
    else if (a.hover) await frame.locator(a.hover).nth(nth).hover()
    else if (a.waitFor) await locate(frame, a.waitFor).waitFor({ state: a.state || 'visible' })
    else if (a.press) await frame.locator('body').press(a.press)
    else if (a.openHash) await frame.evaluate((h) => (location.hash = h), a.openHash)
    else if (a.navigate) await frame.evaluate((k) => window.__uiDiff.navigate(k), a.navigate)
    else if (a.scrollSelector)
      await locate(frame, a.scrollSelector).evaluate(
        (el, y) => (el.scrollTop = y === 'bottom' ? el.scrollHeight : Number(y || 0)),
        a.top,
      )
    else if (a.wait != null) await frame.waitForTimeout(a.wait)
    else throw Error('Unknown action: ' + Object.keys(a)[0])
    if (a.afterMs) await frame.waitForTimeout(a.afterMs)
  }
}
export async function ready(frame, cfg, t) {
  await frame.waitForFunction(() => !!window.__uiDiff)
  if (!frame.parentFrame()) await frame.evaluate((t) => window.__uiDiff.setTheme(t), t)
  await frame.waitForFunction(
    ({ t, style }) => {
      const el = style.selector ? document.querySelector(style.selector) : document.documentElement
      if (!el) return false
      if (style.type === 'attribute')
        return el.getAttribute(style.name || 'data-theme') === (style[t] || t)
      if (style.type === 'class') return el.classList.contains(style[t] || t)
      if (style.type === 'custom') return window.uiDiff?.verifyTheme?.(t) ?? window.__uiDiffTheme === t
      return matchMedia('(prefers-color-scheme: ' + t + ')').matches
    },
    { t, style: cfg.bridge.themeConfig || {} },
  )
  if (cfg.bridge.ready) await locate(frame, cfg.bridge.ready).waitFor({ state: 'visible' })
}
async function crop(frame, item, side) {
  const sel = selector(item, side)
  const vp = await frame.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  const origin = frame.parentFrame() ? await (await frame.frameElement()).boundingBox() : { x: 0, y: 0 }
  if (!origin) throw Error('Hidden frame')
  if (sel === ':viewport') return { x: origin.x, y: origin.y, ...vp }
  const locs = [sel].flat().map((s) => locate(frame, s))
  if (!locs.length) throw Error('Empty selector group')
  for (const l of locs) await l.waitFor({ state: 'visible' })
  await locs[0].scrollIntoViewIfNeeded()
  await frame.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      [...document.images]
        .filter((img) => img.currentSrc && img.loading !== 'lazy')
        .map((img) => img.decode()),
    )
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  })
  const boxes = await Promise.all(locs.map((l) => l.boundingBox()))
  if (boxes.some((b) => !b)) throw Error('Invisible component')
  const pad = item.pad ?? 12
  const x0 = Math.min(...boxes.map((b) => b.x)),
    y0 = Math.min(...boxes.map((b) => b.y))
  const right = Math.max(...boxes.map((b) => b.x + b.width)),
    bottom = Math.max(...boxes.map((b) => b.y + b.height))
  const x = Math.max(origin.x, Math.floor(x0 - pad + (item.dx || 0))),
    y = Math.max(origin.y, Math.floor(y0 - pad + (item.dy || 0)))
  const width = Math.min(
    Math.ceil(item[side + 'Width'] ?? item.width ?? right - x0 + pad * 2),
    Math.floor(origin.x + vp.width - x),
  )
  const height = Math.min(
    Math.ceil(item[side + 'Height'] ?? item.height ?? bottom - y0 + pad * 2),
    Math.floor(origin.y + vp.height - y),
  )
  if (
    width < 1 ||
    height < 1 ||
    boxes.some((b) => b.x + b.width <= x || b.y + b.height <= y || b.x >= x + width || b.y >= y + height)
  )
    throw Error('Target outside viewport')
  return { x, y, width, height }
}
export function observe(page, errors, offline = false) {
  page.on('pageerror', (err) =>
    errors.push('pageerror ' + err.name + ': ' + err.message.split('\n')[0].slice(0, 120)),
  )
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push('console ' + msg.text().split('\n')[0].slice(0, 140))
  })
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(res.status() + ' ' + res.request().resourceType())
  })
  page.on('requestfailed', (req) => {
    if (req.failure()?.errorText !== 'net::ERR_ABORTED') errors.push('Failed ' + req.resourceType())
  })
  if (offline) {
    page.on('request', (req) => {
      if (/^(https?|wss?):/.test(req.url())) errors.push('Network dependency: ' + req.resourceType())
    })
    page.on('websocket', () => errors.push('Live WebSocket'))
  }
}
export const sanitize = (s) =>
  s
    .replace(/(?:https?|file):\/\/[^\s"')]+/g, '[url]')
    .replace(/(?:\/Users\/|\/home\/|[a-z]:\\Users\\)[^\s]+/gi, '[path]')
    .slice(0, 220)
export async function interactive(page, url, role, t) {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  if (await page.locator('[data-view="gallery"]').isVisible())
    await page.locator('[data-view="interactive"]').click()
  if (await page.locator('#changesBtn[aria-pressed=true]').count())
    await page.locator('#changesBtn').click()
  const mode = page.locator('#mode [data-mode="' + role + '"]')
  if (await mode.isVisible()) await mode.click()
  await page.locator('#theme [data-theme="' + t + '"]').click()
  const el = await page.waitForSelector(roleSelector(role) + '[data-ready]')
  return el.contentFrame()
}
export async function capture(browser, model, opts, adapter, scripts, reportPath) {
  const { config, sections, sides } = model
  const captured = {},
    failures = []
  for (const [role, side] of Object.entries(sides)) {
    const output = (captured[role] = Object.create(null))
    for (const item of sections.flatMap((sec) => sec.items)) {
      if (selector(item, role) === null) {
        output[item.id] = { status: 'absent', note: item[role + 'Note'] || 'Absent by design' }
        continue
      }
      const rec = (output[item.id] = { status: 'captured', themes: {} })
      for (const t of ['light', 'dark']) {
        const width = Number(opts.width || 1440),
          height = Number(opts.height || 1000)
        const context = await browser.newContext({
          viewport: { width: width + (reportPath ? 34 : 0), height: height + (reportPath ? 166 : 0) },
          colorScheme: reportPath ? null : t,
          deviceScaleFactor: 2,
          locale: config.lang || 'en-US',
          offline: !!reportPath,
        })
        let frame
        try {
          context.setDefaultTimeout(Number(opts.timeout || 12000))
          if (!reportPath) {
            await adapter.setup?.({ context, role, theme: t, url: side.url, interactive: false })
            if (!side.injected)
              await context.addInitScript({
                content:
                  'if(self===top && location.origin===' +
                  JSON.stringify(new URL(side.url).origin) +
                  '){' +
                  scripts[role] +
                  '\n}',
              })
          }
          const page = await context.newPage(),
            errors = []
          observe(page, errors, !!reportPath)
          if (reportPath) frame = await interactive(page, pathToFileURL(reportPath).href, role, t)
          else {
            await page.goto(side.url, { waitUntil: 'domcontentloaded' })
            frame = page.mainFrame()
          }
          await ready(frame, config, t)
          if (item.scene) await frame.evaluate((s) => window.__uiDiff.navigate(s), item.scene)
          await actions(frame, [...(item.actions || []), ...(item[role + 'Actions'] || [])])
          const clip = await crop(frame, item, role)
          const buf = await page.screenshot({
            clip,
            scale: 'device',
            animations: 'disabled',
            caret: 'hide',
          })
          await actions(frame, [...(item[role + 'Cleanup'] || []), ...(item.cleanup || [])])
          if (errors.length) throw Error([...new Set(errors)].join(', '))
          const w = buf.readUInt32BE(16),
            h = buf.readUInt32BE(20)
          if (w !== clip.width * 2 || h !== clip.height * 2) throw Error('Incorrect screenshot density')
          rec.themes[t] = { width: w, height: h, src: 'data:image/png;base64,' + buf.toString('base64') }
        } catch (err) {
          rec.status = 'failed'
          rec.note = sanitize(t + ' · ' + err.message.split('\n')[0])
          failures.push([role, item.id, rec.note].join(' '))
        } finally {
          await context.close()
        }
      }
      console.log(reportPath ? 'replay' : 'capture', role, item.id, rec.status)
    }
  }
  return { captures: captured, failures }
}
