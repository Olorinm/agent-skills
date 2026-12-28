// Loaded within the pane bridge. Coordinates are relative to the visible viewport.
var ANNO_PALETTE = ['#60a5fa', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#22d3ee']
var annoState = { enabled: false, items: [], notes: '', hovered: -1, drawerOpen: false }
var annoRaf = 0
var annoObserver = null
var annoListening = false

function ensureAnnoStyle() {
  var id = '__ud_anno_style__'
  if (document.getElementById(id)) return
  var st = document.createElement('style')
  st.id = id
  st.textContent = [
    "#__ud_anno_layer__{position:fixed;inset:0;pointer-events:none;z-index:2147483600;overflow:hidden;font:12px/1.5 -apple-system,BlinkMacSystemFont,'PingFang SC','Inter',system-ui,sans-serif}",
    '#__ud_anno_layer__ .ud-anno-svg{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;overflow:visible}',
    '#__ud_anno_layer__ .ud-anno-box{position:fixed;border:1.5px dashed var(--ac);border-radius:8px;background:color-mix(in srgb,var(--ac) 7%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--ac) 16%,transparent);pointer-events:none;transition:opacity .14s ease,background-color .14s ease,box-shadow .14s ease}',
    '#__ud_anno_layer__ .ud-anno-badge{position:absolute;top:-9px;left:-9px;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--ac);color:#0b0c10;font-size:11px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.35);line-height:1}',
    '#__ud_anno_layer__ .ud-anno-badge.inside{top:6px;left:6px}',
    '#__ud_anno_layer__ .ud-anno-card{position:fixed;max-width:256px;min-width:168px;padding:8px 10px 9px;border-radius:10px;pointer-events:auto;cursor:default;background:rgba(22,23,28,.92);color:#eef1f6;border:1px solid color-mix(in srgb,var(--ac) 52%,rgba(255,255,255,.14));box-shadow:0 8px 24px rgba(0,0,0,.42),0 0 0 1px rgba(0,0,0,.22);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);transition:opacity .14s ease,transform .14s ease,border-color .14s ease}',
    ":root[data-theme='light'] #__ud_anno_layer__ .ud-anno-card,:root[data-resolved-theme='light'] #__ud_anno_layer__ .ud-anno-card{background:rgba(255,255,255,.95);color:#181a1f;border-color:color-mix(in srgb,var(--ac) 58%,rgba(15,23,42,.12));box-shadow:0 8px 24px rgba(15,23,42,.14),0 0 0 1px rgba(15,23,42,.05)}",
    '#__ud_anno_layer__ .ud-anno-card-head{display:flex;align-items:center;gap:6px;font-weight:600;font-size:12.5px;line-height:1.35}',
    '#__ud_anno_layer__ .ud-anno-dot{width:16px;height:16px;flex:0 0 16px;border-radius:999px;background:var(--ac);color:#0b0c10;font-size:10.5px;font-weight:700;display:inline-flex;align-items:center;justify-content:center}',
    '#__ud_anno_layer__ .ud-anno-detail{margin-top:4px;font-size:11.5px;line-height:1.5;color:#b8c0cc;white-space:pre-wrap;word-break:break-word}',
    ":root[data-theme='light'] #__ud_anno_layer__ .ud-anno-detail,:root[data-resolved-theme='light'] #__ud_anno_layer__ .ud-anno-detail{color:#525866}",
    "#__ud_anno_layer__[data-focus] .ud-anno-box:not([data-active='1']),#__ud_anno_layer__[data-focus] .ud-anno-card:not([data-active='1']),#__ud_anno_layer__[data-focus] .ud-anno-line:not([data-active='1']){opacity:.3}",
    "#__ud_anno_layer__ .ud-anno-box[data-active='1']{background:color-mix(in srgb,var(--ac) 13%,transparent);box-shadow:0 0 0 2px color-mix(in srgb,var(--ac) 32%,transparent)}",
    "#__ud_anno_layer__ .ud-anno-card[data-active='1']{border-color:var(--ac);z-index:5}",
    '#__ud_anno_layer__ .ud-anno-float{position:fixed;top:58px;right:14px;pointer-events:auto;max-width:300px;display:flex;flex-direction:column;align-items:flex-end;gap:6px;z-index:10}',
    '#__ud_anno_layer__ .ud-anno-pill{border:1px solid rgba(255,255,255,.16);background:rgba(22,23,28,.9);color:#e5e7eb;border-radius:999px;padding:4px 10px;font:inherit;font-size:11.5px;font-weight:500;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3);backdrop-filter:blur(10px)}',
    ":root[data-theme='light'] #__ud_anno_layer__ .ud-anno-pill,:root[data-resolved-theme='light'] #__ud_anno_layer__ .ud-anno-pill{background:rgba(255,255,255,.94);color:#1f2329;border-color:rgba(15,23,42,.14);box-shadow:0 4px 14px rgba(15,23,42,.1)}",
    '#__ud_anno_layer__ .ud-anno-panel{width:296px;max-height:60vh;overflow:auto;padding:10px 12px;border-radius:11px;background:rgba(22,23,28,.94);color:#eef1f6;border:1px solid rgba(255,255,255,.14);box-shadow:0 10px 28px rgba(0,0,0,.45);backdrop-filter:blur(12px)}',
    ":root[data-theme='light'] #__ud_anno_layer__ .ud-anno-panel,:root[data-resolved-theme='light'] #__ud_anno_layer__ .ud-anno-panel{background:rgba(255,255,255,.96);color:#181a1f;border-color:rgba(15,23,42,.12);box-shadow:0 10px 28px rgba(15,23,42,.14)}",
    '#__ud_anno_layer__ .ud-anno-panel-hd{font-size:11.5px;font-weight:600;color:#9ca3af;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center}',
    '#__ud_anno_layer__ .ud-anno-miss-item{padding:6px 8px;border-radius:7px;margin-top:4px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.06)}',
    ":root[data-theme='light'] #__ud_anno_layer__ .ud-anno-miss-item,:root[data-resolved-theme='light'] #__ud_anno_layer__ .ud-anno-miss-item{background:rgba(15,23,42,.03);border-color:rgba(15,23,42,.07)}",
    '#__ud_anno_layer__ .ud-anno-jump{margin-top:4px;border:0;background:transparent;color:#60a5fa;padding:0;font:inherit;font-size:11.5px;cursor:pointer;text-decoration:underline}',
  ].join('\n')
  document.head.appendChild(st)
}

function visibleClippedRect(el) {
  if (!el || !el.getBoundingClientRect) return null
  var r = el.getBoundingClientRect()
  if (r.width < 2 || r.height < 2) return null
  var cs = getComputedStyle(el)
  if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0)
    return null
  var left = Math.max(0, r.left),
    top = Math.max(0, r.top)
  var right = Math.min(window.innerWidth, r.right),
    bottom = Math.min(window.innerHeight, r.bottom)
  var cur = el.parentElement
  while (cur && cur !== document.body && cur !== document.documentElement) {
    var pcs = getComputedStyle(cur)
    var ov = (pcs.overflow || '') + ' ' + (pcs.overflowX || '') + ' ' + (pcs.overflowY || '')
    if (/(auto|scroll|hidden|clip)/.test(ov)) {
      var pr = cur.getBoundingClientRect()
      left = Math.max(left, pr.left)
      top = Math.max(top, pr.top)
      right = Math.min(right, pr.right)
      bottom = Math.min(bottom, pr.bottom)
    }
    cur = cur.parentElement
  }
  if (right - left < 6 || bottom - top < 6) return null
  return {
    left: left,
    top: top,
    right: right,
    bottom: bottom,
    width: right - left,
    height: bottom - top,
  }
}

function findAnnoTarget(item) {
  if (!item || !item.selector) return null
  var nodes
  try {
    nodes = document.querySelectorAll(item.selector)
  } catch (_) {
    return null
  }
  var textNeedle = item.text ? String(item.text).trim() : ''
  for (var i = 0; i < nodes.length; i++) {
    var el = nodes[i]
    if (el.closest && el.closest('#__ud_anno_layer__')) continue
    var clip = visibleClippedRect(el)
    if (!clip) continue
    if (textNeedle && (el.innerText || el.textContent || '').indexOf(textNeedle) === -1) continue
    return { el: el, rect: clip }
  }
  return null
}

function rectOverlapArea(a, b) {
  var x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  var y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
  return x * y
}

function pickCalloutPlacement(targetRect, cardW, cardH, preferredSide, targetBoxes, placedCards) {
  var vw = window.innerWidth,
    vh = window.innerHeight
  var pad = 10,
    gap = 16
  var order = ['right', 'left', 'top', 'bottom']
  if (preferredSide && order.indexOf(preferredSide) !== -1) {
    order = [preferredSide].concat(
      order.filter(function (s) {
        return s !== preferredSide
      }),
    )
  }
  function makeCand(side, shiftY, shiftX) {
    var left, top
    if (side === 'right') {
      left = targetRect.right + gap + (shiftX || 0)
      top = targetRect.top + (targetRect.height - cardH) / 2 + (shiftY || 0)
    } else if (side === 'left') {
      left = targetRect.left - gap - cardW + (shiftX || 0)
      top = targetRect.top + (targetRect.height - cardH) / 2 + (shiftY || 0)
    } else if (side === 'top') {
      left = targetRect.left + (targetRect.width - cardW) / 2 + (shiftX || 0)
      top = targetRect.top - gap - cardH + (shiftY || 0)
    } else {
      left = targetRect.left + (targetRect.width - cardW) / 2 + (shiftX || 0)
      top = targetRect.bottom + gap + (shiftY || 0)
    }
    var overflow =
      Math.max(0, pad - left) +
      Math.max(0, left + cardW - (vw - pad)) +
      Math.max(0, pad - top) +
      Math.max(0, top + cardH - (vh - pad))
    left = Math.max(pad, Math.min(vw - pad - cardW, left))
    top = Math.max(pad, Math.min(vh - pad - cardH, top))
    var box = {
      left: left,
      top: top,
      right: left + cardW,
      bottom: top + cardH,
      width: cardW,
      height: cardH,
    }
    var score = overflow * 250
    for (var i = 0; i < targetBoxes.length; i++) {
      score += rectOverlapArea(box, targetBoxes[i]) * 4
    }
    for (var j = 0; j < placedCards.length; j++) {
      score += rectOverlapArea(box, placedCards[j]) * 12
    }
    return { side: side, box: box, score: score }
  }

  var best = null
  for (var s = 0; s < order.length; s++) {
    var side = order[s]
    var shifts = side === 'right' || side === 'left' ? [0, -48, 48, -96, 96] : [0, -72, 72, -144, 144]
    for (var k = 0; k < shifts.length; k++) {
      var cand =
        side === 'right' || side === 'left' ? makeCand(side, shifts[k], 0) : makeCand(side, 0, shifts[k])
      cand.score += s * 15 + Math.abs(shifts[k]) * 0.25
      if (!best || cand.score < best.score) best = cand
    }
  }
  return best
}

function anchorPoints(targetBox, cardBox) {
  var tcx = (targetBox.left + targetBox.right) / 2
  var tcy = (targetBox.top + targetBox.bottom) / 2
  var ccx = (cardBox.left + cardBox.right) / 2
  var ccy = (cardBox.top + cardBox.bottom) / 2
  var dx = ccx - tcx,
    dy = ccy - tcy
  var x1, y1, x2, y2
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx >= 0) {
      x1 = targetBox.right
      y1 = Math.max(targetBox.top + 8, Math.min(targetBox.bottom - 8, ccy))
      x2 = cardBox.left
      y2 = ccy
    } else {
      x1 = targetBox.left
      y1 = Math.max(targetBox.top + 8, Math.min(targetBox.bottom - 8, ccy))
      x2 = cardBox.right
      y2 = ccy
    }
  } else {
    if (dy >= 0) {
      x1 = Math.max(targetBox.left + 10, Math.min(targetBox.right - 10, ccx))
      y1 = targetBox.bottom
      x2 = ccx
      y2 = cardBox.top
    } else {
      x1 = Math.max(targetBox.left + 10, Math.min(targetBox.right - 10, ccx))
      y1 = targetBox.top
      x2 = ccx
      y2 = cardBox.bottom
    }
  }
  return { x1: x1, y1: y1, x2: x2, y2: y2 }
}

function applyAnnoFocus(layer, idx) {
  annoState.hovered = idx
  if (!layer) return
  if (idx < 0) layer.removeAttribute('data-focus')
  else layer.setAttribute('data-focus', String(idx))
  var els = layer.querySelectorAll('[data-anno-idx]')
  for (var i = 0; i < els.length; i++) {
    els[i].setAttribute('data-active', Number(els[i].getAttribute('data-anno-idx')) === idx ? '1' : '0')
  }
}

function teardownAnnotations() {
  if (annoRaf) {
    cancelAnimationFrame(annoRaf)
    annoRaf = 0
  }
  var layer = document.getElementById('__ud_anno_layer__')
  if (layer) layer.remove()
  if (annoObserver) {
    annoObserver.disconnect()
    annoObserver = null
  }
  if (annoListening) {
    window.removeEventListener('resize', scheduleAnnoRender)
    window.removeEventListener('scroll', scheduleAnnoRender, true)
    annoListening = false
  }
}

function renderAnnotationsNow() {
  annoRaf = 0
  if (!annoState.enabled) {
    teardownAnnotations()
    return
  }
  ensureAnnoStyle()
  var layer = document.getElementById('__ud_anno_layer__')
  if (!layer) {
    layer = document.createElement('div')
    layer.id = '__ud_anno_layer__'
    document.body.appendChild(layer)
  }
  layer.innerHTML = ''
  layer.removeAttribute('data-focus')

  var items = Array.isArray(annoState.items) ? annoState.items : []
  var matched = []
  var unmatched = []
  for (var i = 0; i < items.length; i++) {
    var it = items[i] || {}
    var color = it.color || ANNO_PALETTE[i % ANNO_PALETTE.length]
    var found = findAnnoTarget(it)
    if (found) {
      var r = found.rect
      var off = it.offset != null ? Number(it.offset) : 4
      var box = {
        left: Math.max(2, r.left - off),
        top: Math.max(2, r.top - off),
        right: Math.min(window.innerWidth - 2, r.right + off),
        bottom: Math.min(window.innerHeight - 2, r.bottom + off),
      }
      box.width = Math.max(8, box.right - box.left)
      box.height = Math.max(8, box.bottom - box.top)
      matched.push({ idx: i, item: it, color: color, box: box })
    } else {
      unmatched.push({ idx: i, item: it, color: color })
    }
  }

  var svgNS = 'http://www.w3.org/2000/svg'
  var svg = document.createElementNS(svgNS, 'svg')
  svg.setAttribute('class', 'ud-anno-svg')
  layer.appendChild(svg)

  var targetBoxes = matched.map(function (m) {
    return m.box
  })
  var placedCards = []

  // First create cards off-screen to measure exact width/height, then place cleanly.
  var entries = matched.map(function (m) {
    var boxEl = document.createElement('div')
    boxEl.className = 'ud-anno-box'
    boxEl.setAttribute('data-anno-idx', String(m.idx))
    boxEl.style.setProperty('--ac', m.color)
    boxEl.style.boxSizing = 'border-box'
    boxEl.style.left = m.box.left + 'px'
    boxEl.style.top = m.box.top + 'px'
    boxEl.style.width = m.box.width + 'px'
    boxEl.style.height = m.box.height + 'px'
    var badge = document.createElement('span')
    badge.className = 'ud-anno-badge' + (m.box.top < 14 || m.box.left < 14 ? ' inside' : '')
    badge.textContent = String(m.idx + 1)
    boxEl.appendChild(badge)
    layer.appendChild(boxEl)

    var card = document.createElement('div')
    card.className = 'ud-anno-card'
    card.setAttribute('data-anno-idx', String(m.idx))
    card.style.setProperty('--ac', m.color)
    card.style.boxSizing = 'border-box'
    card.style.left = '-9999px'
    card.style.top = '-9999px'

    var head = document.createElement('div')
    head.className = 'ud-anno-card-head'
    var dot = document.createElement('span')
    dot.className = 'ud-anno-dot'
    dot.textContent = String(m.idx + 1)
    var title = document.createElement('span')
    title.textContent = m.item.label || '改动 ' + (m.idx + 1)
    head.appendChild(dot)
    head.appendChild(title)
    card.appendChild(head)

    var detailText = m.item.detail || m.item.note || m.item.description || ''
    if (detailText) {
      var detail = document.createElement('div')
      detail.className = 'ud-anno-detail'
      detail.textContent = detailText
      card.appendChild(detail)
    }

    card.addEventListener('mouseenter', function () {
      applyAnnoFocus(layer, m.idx)
    })
    card.addEventListener('mouseleave', function () {
      applyAnnoFocus(layer, -1)
    })
    layer.appendChild(card)

    var cr = card.getBoundingClientRect()
    return { m: m, card: card, w: Math.ceil(cr.width), h: Math.ceil(cr.height) }
  })

  entries.forEach(function (ent) {
    var placed = pickCalloutPlacement(
      ent.m.box,
      ent.w,
      ent.h,
      ent.m.item.side || 'auto',
      targetBoxes,
      placedCards,
    )
    placedCards.push(placed.box)
    ent.card.style.left = Math.round(placed.box.left) + 'px'
    ent.card.style.top = Math.round(placed.box.top) + 'px'

    var pts = anchorPoints(ent.m.box, placed.box)
    var g = document.createElementNS(svgNS, 'g')
    g.setAttribute('class', 'ud-anno-line')
    g.setAttribute('data-anno-idx', String(ent.m.idx))
    var line = document.createElementNS(svgNS, 'line')
    line.setAttribute('x1', String(pts.x1))
    line.setAttribute('y1', String(pts.y1))
    line.setAttribute('x2', String(pts.x2))
    line.setAttribute('y2', String(pts.y2))
    line.setAttribute('stroke', ent.m.color)
    line.setAttribute('stroke-width', '1.4')
    line.setAttribute('stroke-dasharray', '3 3')
    line.setAttribute('stroke-opacity', '0.85')
    var dot = document.createElementNS(svgNS, 'circle')
    dot.setAttribute('cx', String(pts.x1))
    dot.setAttribute('cy', String(pts.y1))
    dot.setAttribute('r', '3')
    dot.setAttribute('fill', ent.m.color)
    g.appendChild(line)
    g.appendChild(dot)
    svg.appendChild(g)
  })

  // Fallback floating summary for unmatched items (other scenes/collapsed states) or plain --notes.
  var hasPlainNotes = !items.length && annoState.notes && annoState.notes.trim()
  if (unmatched.length > 0 || hasPlainNotes) {
    var wrap = document.createElement('div')
    wrap.className = 'ud-anno-float'
    var openByDefault = hasPlainNotes || matched.length === 0 || annoState.drawerOpen
    var pill = document.createElement('button')
    pill.type = 'button'
    pill.className = 'ud-anno-pill'
    pill.textContent = hasPlainNotes
      ? openByDefault
        ? '改动说明 ▴'
        : '改动说明 ▾'
      : '另有 ' + unmatched.length + ' 处改动未在当前视图 ' + (openByDefault ? '▴' : '▾')
    wrap.appendChild(pill)

    var panel = document.createElement('div')
    panel.className = 'ud-anno-panel'
    if (!openByDefault) panel.style.display = 'none'

    if (hasPlainNotes) {
      var nhd = document.createElement('div')
      nhd.className = 'ud-anno-panel-hd'
      nhd.textContent = '本次改动清单'
      panel.appendChild(nhd)
      var pre = document.createElement('div')
      pre.className = 'ud-anno-detail'
      pre.style.marginTop = '0'
      pre.textContent = annoState.notes.trim()
      panel.appendChild(pre)
    } else {
      var hd = document.createElement('div')
      hd.className = 'ud-anno-panel-hd'
      hd.textContent = '其他场景 / 折叠态改动'
      panel.appendChild(hd)
      unmatched.forEach(function (u) {
        var row = document.createElement('div')
        row.className = 'ud-anno-miss-item'
        var rh = document.createElement('div')
        rh.className = 'ud-anno-card-head'
        var d = document.createElement('span')
        d.className = 'ud-anno-dot'
        d.style.background = u.color
        d.textContent = String(u.idx + 1)
        var t = document.createElement('span')
        t.textContent = u.item.label || '改动 ' + (u.idx + 1)
        rh.appendChild(d)
        rh.appendChild(t)
        row.appendChild(rh)
        var txt = u.item.detail || u.item.note || u.item.description || ''
        if (txt) {
          var dt = document.createElement('div')
          dt.className = 'ud-anno-detail'
          dt.textContent = txt
          row.appendChild(dt)
        }
        if (u.item.scene) {
          var jmp = document.createElement('button')
          jmp.type = 'button'
          jmp.className = 'ud-anno-jump'
          jmp.textContent = '切换到「' + u.item.scene + '」查看 →'
          jmp.addEventListener('click', function () {
            navigate(u.item.scene)
            setTimeout(scheduleAnnoRender, 220)
          })
          row.appendChild(jmp)
        }
        panel.appendChild(row)
      })
    }

    pill.addEventListener('click', function () {
      var nowOpen = panel.style.display === 'none'
      annoState.drawerOpen = nowOpen
      panel.style.display = nowOpen ? '' : 'none'
      pill.textContent = hasPlainNotes
        ? nowOpen
          ? '改动说明 ▴'
          : '改动说明 ▾'
        : '另有 ' + unmatched.length + ' 处改动未在当前视图 ' + (nowOpen ? '▴' : '▾')
    })
    wrap.appendChild(panel)
    layer.appendChild(wrap)
  }

  if (!annoListening) {
    window.addEventListener('resize', scheduleAnnoRender)
    window.addEventListener('scroll', scheduleAnnoRender, true)
    annoListening = true
  }
  if (!annoObserver && typeof MutationObserver !== 'undefined' && document.body) {
    annoObserver = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var t = mutations[i].target
        if (t && t.id === '__ud_anno_layer__') continue
        if (t && t.closest && t.closest('#__ud_anno_layer__')) continue
        scheduleAnnoRender()
        return
      }
    })
    annoObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'data-theme', 'data-resolved-theme', 'aria-expanded'],
    })
  }
}

function scheduleAnnoRender() {
  if (!annoState.enabled || annoRaf) return
  annoRaf = requestAnimationFrame(renderAnnotationsNow)
}

function setAnnotations(payload) {
  annoState.enabled = !!(payload && payload.enabled)
  if (payload && Array.isArray(payload.items)) annoState.items = payload.items
  if (payload && typeof payload.notes === 'string') annoState.notes = payload.notes
  if (!annoState.enabled) {
    teardownAnnotations()
  } else {
    scheduleAnnoRender()
  }
}
