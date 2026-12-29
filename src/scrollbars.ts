// Saját görgetősávok egy görgethető dobozhoz, vízszintesen és függőlegesen. A böngésző sávja sehol nem látszik.

export function scrollbars(sc: HTMLElement): { x: HTMLElement; y: HTMLElement; destroy(): void } {
  sc.classList.add('ns')
  const make = (axis: 'x' | 'y') => {
    const X = axis === 'x', thumb = document.createElement('i'), bar = document.createElement('div')
    bar.className = `sb sb-${axis}`
    bar.setAttribute('aria-hidden', 'true')
    bar.hidden = true
    bar.append(thumb)
    const size = () => (X ? [sc.clientWidth, sc.scrollWidth, sc.scrollLeft] : [sc.clientHeight, sc.scrollHeight, sc.scrollTop])
    const draw = () => {
      const [view, all, at] = size()
      bar.hidden = all - view < 2
      if (bar.hidden) return
      const len = Math.max(12, (view / all) * 100), pos = (at / (all - view)) * (100 - len)
      thumb.style.cssText = X ? `width:${len}%;left:${pos}%` : `height:${len}%;top:${pos}%`
    }
    bar.addEventListener('pointerdown', e => {
      e.preventDefault()
      const r = bar.getBoundingClientRect(), t = thumb.getBoundingClientRect(), track = X ? r.width : r.height, len = X ? t.width : t.height, p = (m: PointerEvent) => (X ? m.clientX - r.left : m.clientY - r.top)
      // A sávra kattintva a fogó az egér alá ugrik, onnan húzható tovább.
      const grab = thumb.contains(e.target as Node) ? p(e) - (X ? t.left - r.left : t.top - r.top) : len / 2
      const go = (m: PointerEvent) => { const [view, all] = size(), v = ((p(m) - grab) / (track - len)) * (all - view); if (X) sc.scrollLeft = v; else sc.scrollTop = v }
      bar.setPointerCapture(e.pointerId)
      bar.classList.add('on')
      go(e)
      bar.addEventListener('pointermove', go)
      bar.addEventListener('lostpointercapture', () => { bar.removeEventListener('pointermove', go); bar.classList.remove('on') }, { once: true })
    })
    return { bar, draw }
  }
  const x = make('x'), y = make('y'), draw = () => { x.draw(); y.draw(); sc.classList.toggle('more', sc.scrollHeight - sc.clientHeight - sc.scrollTop > 1); sc.classList.toggle('less', sc.scrollTop > 1) }
  sc.addEventListener('scroll', draw, { passive: true })
  sc.addEventListener('input', draw)
  const ro = new ResizeObserver(draw)
  ro.observe(sc)
  if (sc.firstElementChild) ro.observe(sc.firstElementChild)
  return { x: x.bar, y: y.bar, destroy: () => ro.disconnect() }
}
