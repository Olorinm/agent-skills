const $ = (s) => document.querySelector(s)
const model = JSON.parse($('#model').textContent)
const { config: c, sides, sections = [], captures = {} } = model
const roles = Object.keys(sides)
const frames = {},
  caps = {},
  styles = []
let theme = c.theme,
  mode = c.mode,
  changes = c.annotateOpen,
  sync = true,
  mounted = false,
  seq = 0,
  scene = c.initial
const zh = c.lang?.startsWith('zh')
const tr = (en, cn) => (zh ? cn : en)
document.documentElement.lang = c.lang || 'en'
document.title = $('#title').textContent = c.title
function el(parent, name, text, cls) {
  const node = document.createElement(name)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  parent.append(node)
  return node
}
function btn(parent, title, click, cls) {
  const b = el(parent, 'button', title, cls)
  b.onclick = click
  return b
}
function active(node, on) {
  node.setAttribute('aria-pressed', String(!!on))
}
function send(role, type, value) {
  if (!caps[role]) return
  frames[role].contentWindow.postMessage(
    { v: 1, token: c.session, type, value, id: ++seq },
    sides[role].doc ? '*' : new URL(sides[role].url).origin,
  )
}
function setTheme(t) {
  theme = t
  document.documentElement.dataset.theme = t
  for (const b of $('#theme').children) active(b, b.dataset.theme === t)
  for (const img of document.querySelectorAll('img[data-id]')) {
    const rec = captures[img.dataset.side][img.dataset.id].themes[t]
    img.src = rec.src
    img.width = Math.round(rec.width / 2)
  }
  for (const r of roles)
    if (frames[r]) {
      frames[r].style.colorScheme = t
      send(r, 'theme', t)
    }
}
for (const t of ['light', 'dark']) {
  const b = btn($('#theme'), t === 'light' ? tr('Light', '浅色') : tr('Dark', '深色'), () => setTheme(t))
  b.dataset.theme = t
}
function setMode(m) {
  mode = roles.length === 1 ? 'after' : m
  $('#panes').dataset.mode = mode
  for (const b of $('#mode').children) active(b, b.dataset.mode === mode)
  for (const r of roles)
    if (frames[r]) frames[r].closest('.pane').hidden = mode !== 'split' && mode !== r
  syncBtn.hidden = mode !== 'split' || !roles.every((r) => caps[r]?.sync)
  apply()
}
const tools = $('#tools')
for (const [id, t] of [
  ['split', tr('Split', '左右并排')],
  ['before', tr('Before', '仅改前')],
  ['after', tr('After', '仅改后')],
]) {
  btn($('#mode'), t, () => setMode(id)).dataset.mode = id
}
$('#mode').hidden = roles.length === 1
function select(items, change) {
  const s = el(tools, 'select')
  for (const it of items) el(s, 'option', it.label).value = it.target
  s.onchange = () => change(s.value)
  return s
}
const vp = select(
  ['auto', '1280', '900', '390'].map((x) => ({
    label: x === 'auto' ? tr('Fit', '自适应') : x + 'px',
    target: x,
  })),
  (value) => {
    for (const f of Object.values(frames)) f.style.width = value === 'auto' ? '100%' : value + 'px'
  },
)
vp.setAttribute('aria-label', 'Viewport')
let scenePicker
function jump(value) {
  scene = value
  if (scenePicker) scenePicker.value = value
  for (const r of roles) send(r, 'navigate', value)
}
if (c.scenes?.length) {
  scenePicker = select(c.scenes, jump)
  if (scene) scenePicker.value = scene
}
const syncBtn = btn(tools, tr('Sync', '两栏联动'), () => {
  sync = !sync
  active(syncBtn, sync)
})
active(syncBtn, true)
const changeBtn = btn(tools, tr('Changes · A', '改动标注 · A'), () => {
  changes = !changes
  if (changes && mode === 'before') setMode('after')
  apply()
})
changeBtn.id = 'changesBtn'
changeBtn.hidden = !(c.annotations?.length || c.notes)
function apply() {
  active(changeBtn, changes)
  const items = c.annotations || []
  const extra = changes ? items.map((it) => it.css || '') : []
  send('after', 'css', [...styles, ...extra].join('\n'))
  send('after', 'annotate', { enabled: changes, items, notes: c.notes })
  $('#notes').hidden = !changes || !!caps.after?.annotations || $('#interactive').hidden
  $('#notes').textContent =
    items.map((x) => [x.label, x.detail].filter(Boolean).join(' · ')).join('\n') || c.notes
}
for (const [i, group] of (c.variants || []).entries()) {
  if (group.label) el(tools, 'small', group.label)
  const bar = el(tools, 'div', null, 'group')
  for (const opt of group.options)
    btn(bar, opt.label || opt.id, () => {
      for (const b of bar.children) active(b, b.textContent === (opt.label || opt.id))
      styles[i] = opt.css
      apply()
    })
  bar.firstChild?.click()
}
function key(k) {
  if ($('#zoom').open) return
  if (k === 't') {
    setTheme(theme === 'dark' ? 'light' : 'dark')
    return
  }
  if ($('#interactive').hidden) return
  if (k === 'a' && !changeBtn.hidden) changeBtn.click()
  if (['1', '2', '3'].includes(k)) setMode(['split', 'before', 'after'][k - 1])
}
addEventListener('keydown', (e) => {
  if (
    e.isComposing ||
    e.defaultPrevented ||
    e.repeat ||
    e.altKey ||
    e.metaKey ||
    e.ctrlKey ||
    e.target.isContentEditable ||
    e.target.closest?.('input,textarea,select,[role="textbox"]')
  )
    return
  key(e.key.toLowerCase())
})
addEventListener('message', (e) => {
  const d = e.data
  const r = roles.find((r) => frames[r]?.contentWindow === e.source)
  if (
    !r ||
    !d ||
    d.token !== c.session ||
    d.v !== 1 ||
    e.origin !== (sides[r].doc ? 'null' : new URL(sides[r].url).origin)
  )
    return
  if (d.type === 'ready') {
    caps[r] = d.capabilities
    frames[r].dataset.ready = 'true'
    send(r, 'theme', theme)
    if (scene && scene !== c.initial) send(r, 'navigate', scene)
    setMode(mode)
  } else if (d.type === 'key') key(d.key)
  else if (d.type === 'sync' && sync && mode === 'split') {
    if (scenePicker) scenePicker.value = d.key
    for (const other of roles) if (other !== r) send(other, 'navigate', d.key)
  } else if (d.type === 'error') console.error('Bridge:', d.error)
})
function mount() {
  if (mounted) return
  mounted = true
  for (const r of roles) {
    const side = sides[r]
    const pane = el($('#panes'), 'div', null, 'pane')
    const label = el(pane, 'div', side.label, 'label')
    if (side.url) {
      const link = el(label, 'a', tr('Open ↗', '独立打开 ↗'))
      link.href = side.url
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
    }
    if (side.blocked) {
      el(pane, 'p', tr('Embedding blocked. Open the original page.', '页面禁止嵌入，请独立打开。'))
      continue
    }
    const wrap = el(pane, 'div', null, 'wrap')
    const f = (frames[r] = document.createElement('iframe'))
    f.id = r === 'before' ? 'frameBefore' : 'frameAfter'
    f.title = side.label
    f.name = 'preview-' + r
    f.style.colorScheme = theme
    if (side.doc) {
      f.setAttribute('sandbox', 'allow-scripts')
      f.srcdoc = side.doc
    } else f.src = side.url
    wrap.append(f)
  }
  setMode(mode)
}
function view(which) {
  const live = which === 'interactive'
  if (live && model.separate) {
    window.open(model.separate, '_blank', 'noopener')
    return
  }
  $('#gallery').hidden = live
  $('#interactive').hidden = !live
  for (const b of $('#views').children) active(b, b.dataset.view === which)
  if (live) mount()
  apply()
}
for (const v of ['gallery', 'interactive']) {
  const b = btn(
    $('#views'),
    v === 'gallery' ? tr('Overview', '组件总览') : tr('Interactive', '真实交互'),
    () => view(v),
  )
  b.dataset.view = v
  if (v === 'gallery' && !sections.length) b.hidden = true
}
for (const [idx, sec] of sections.entries()) {
  const section = el($('#sections'), 'section')
  section.id = 'section-' + idx
  el($('nav'), 'a', sec.title).href = '#' + section.id
  el(section, 'h2', sec.title)
  if (sec.description) el(section, 'p', sec.description)
  for (const item of sec.items) {
    const article = el(section, 'article')
    const top = el(article, 'div', null, 'row')
    el(top, 'h3', item.title || item.id)
    btn(
      top,
      tr('Inspect ↗', '查看交互 ↗'),
      () => {
        view('interactive')
        if (item.scene) jump(item.scene)
      },
      'jump',
    )
    if (item.detail) el(article, 'p', item.detail)
    const pair = el(article, 'div', null, 'pair')
    if (roles.length === 1) pair.style.gridTemplateColumns = '1fr'
    for (const r of roles) {
      const rec = captures[r][item.id]
      const fig = el(pair, 'figure')
      fig.dataset.status = rec.status
      el(fig, 'figcaption', sides[r].label)
      if (rec.status !== 'captured') {
        el(fig, 'p', rec.note)
        continue
      }
      const b = btn(fig, '', () => {
        $('#zoom img').src = img.src
        $('#zoom img').className = ''
        $('#zoom').showModal()
      })
      const img = el(b, 'img')
      img.alt = item.title || item.id
      img.dataset.side = r
      img.dataset.id = item.id
    }
  }
}
$('#close').onclick = () => $('#zoom').close()
$('#zoom img').onclick = (e) => e.target.classList.toggle('full')
setTheme(theme)
view(sections.length ? 'gallery' : 'interactive')
