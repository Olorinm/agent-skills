const hooks = window.uiDiff || {}
const theme = cfg.themeConfig || { type: 'media' }
const token = cfg.session
const targetOrigin = cfg.parentOrigin || '*'
const send = (type, payload = {}) => {
  if (parent !== window) parent.postMessage({ v: 1, token, type, ...payload }, targetOrigin)
}
const root = document.documentElement
const seen = new Set()
let navigating = false
async function setTheme(value) {
  const scope = (theme.selector && document.querySelector(theme.selector)) || document.documentElement
  if (scope) {
    scope.style.colorScheme = value
    if (theme.type === 'attribute') scope.setAttribute(theme.name || 'data-theme', theme[value] || value)
    if (theme.type === 'class') {
      scope.classList.remove(theme.dark || 'dark', theme.light || 'light')
      scope.classList.add(theme[value] || value)
    }
  }
  if (hooks.setTheme) await hooks.setTheme(value, cfg.role)
  window.__uiDiffTheme = value
  scheduleAnnoRender()
}
async function navigate(key) {
  if (!key) return
  navigating = true
  try {
    if (hooks.navigate) await hooks.navigate(key)
    else if (hooks.applySync) await hooks.applySync(key)
    else if (cfg.sync) {
      const node = [...document.querySelectorAll(cfg.sync.selector)].find(
        (n) => n.getAttribute(cfg.sync.key) === key,
      )
      if (!node) throw Error('No matching sync target')
      node.click()
    } else if (String(key).startsWith('#')) location.hash = key
    scheduleAnnoRender()
  } finally {
    navigating = false
  }
}
let pendingCss
function css(value) {
  if (!pendingCss) pendingCss = document.createElement('style')
  pendingCss.textContent = value
  if (!pendingCss.isConnected) document.head.append(pendingCss)
}
addEventListener('message', async (e) => {
  const d = e.data
  if (e.source !== parent || !d || d.token !== token || d.v !== 1 || !d.id || seen.has(d.id)) return
  if (e.origin !== (cfg.parentOrigin || 'null')) return
  seen.add(d.id)
  if (seen.size > 256) seen.delete(seen.values().next().value)
  try {
    if (d.type === 'theme') await setTheme(d.value)
    else if (d.type === 'navigate') await navigate(d.value)
    else if (d.type === 'annotate') setAnnotations(d.value)
    else if (d.type === 'css') css(d.value)
    else return
    send('ack', { id: d.id })
  } catch (err) {
    send('error', { id: d.id, error: err.message })
  }
})
const notify = (key) => {
  if (key && !navigating) send('sync', { key })
}
document.addEventListener(
  'click',
  (e) => {
    if (!e.isTrusted || navigating) return
    const key = hooks.getSyncKey
      ? hooks.getSyncKey(e)
      : cfg.sync && e.target.closest(cfg.sync.selector)?.getAttribute(cfg.sync.key)
    if (key) notify(key)
  },
  true,
)
if (hooks.getRoute) {
  for (const type of ['hashchange', 'popstate']) addEventListener(type, () => notify(hooks.getRoute()))
  hooks.onRoute?.(notify)
}
document.addEventListener('keydown', (e) => {
  if (
    e.defaultPrevented ||
    e.isComposing ||
    e.repeat ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.target.isContentEditable ||
    e.target.closest?.('input,textarea,select,[role="textbox"]')
  )
    return
  if (['a', 't', '1', '2', '3'].includes(e.key.toLowerCase())) send('key', { key: e.key.toLowerCase() })
})
function readyFor(selector) {
  if (!selector || document.querySelector(selector)) return
  return new Promise((resolve) => {
    const ob = new MutationObserver(() => {
      if (document.querySelector(selector)) {
        ob.disconnect()
        resolve()
      }
    })
    ob.observe(document, { subtree: true, childList: true, attributes: true })
  })
}
async function boot() {
  await readyFor(cfg.ready)
  await hooks.ready?.()
  await setTheme(cfg.theme)
  if (cfg.initial) await navigate(cfg.initial)
  window.__uiDiff = { setTheme, navigate, setAnnotations, role: cfg.role }
  send('ready', {
    capabilities: {
      sync: !!(cfg.sync || hooks.navigate || hooks.applySync),
      annotations: true,
      theme: true,
    },
  })
}
if (root && theme.type !== 'custom' && !hooks.setTheme) setTheme(cfg.theme)
if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', boot, { once: true })
else boot()
