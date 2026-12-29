import { createRequire } from 'node:module'

const require = createRequire(new URL('./assembly-check/package.json', import.meta.url))

export async function textLayoutProblems(column) {
  return column.evaluateAll(inspectText, { mode: 'layout' })
}

export async function responseProblems(response, expected) {
  if (typeof expected !== 'string' || !expected.trim()) throw new Error('Specify the expected visible response text.')
  return response.evaluateAll(inspectText, { mode: 'response', expected })
}

export async function contrastResults(region) {
  if (await region.count() !== 1 || !await region.isVisible()) throw new Error('Choose one visible region for the contrast check.')
  await region.page().evaluate(require('axe-core').source)
  return region.evaluate(async (element) => {
    const { violations, incomplete } = await window.axe.run(element, {
      runOnly: { type: 'rule', values: ['color-contrast'] },
      resultTypes: ['violations', 'incomplete'],
    })
    const summarize = (items) => items.map(({ id, nodes }) => ({
      id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    }))
    return { violations: summarize(violations), incomplete: summarize(incomplete) }
  })
}

function inspectText(elements, { mode, expected }) {
  const response = mode === 'response'
  const root = elements[0]
  const problems = new Map()
  const add = (kind, node = root, text, severity = 'error') => {
    const target = node?.id ? `#${node.id}` : node?.localName ?? null
    const key = `${kind}:${target}:${text ?? ''}`
    problems.set(key, { kind, target, severity, ...(text ? { text } : {}) })
  }
  if (elements.length !== 1) {
    add(elements.length ? 'ambiguous-target' : response ? 'missing-response' : 'missing-column')
    return [...problems.values()]
  }
  const document = root.ownerDocument
  const view = document.defaultView
  const viewport = view.visualViewport
  const viewportBox = {
    left: viewport?.offsetLeft ?? 0, top: viewport?.offsetTop ?? 0,
    right: (viewport?.offsetLeft ?? 0) + (viewport?.width ?? document.documentElement.clientWidth),
    bottom: (viewport?.offsetTop ?? 0) + (viewport?.height ?? document.documentElement.clientHeight),
  }
  const tolerance = 1.5
  const styles = new Map()
  const styleOf = (element) => {
    if (!styles.has(element)) styles.set(element, view.getComputedStyle(element))
    return styles.get(element)
  }
  const ancestorsOf = (element) => {
    const ancestors = []
    for (let current = element; current; current = current.parentElement) ancestors.push(current)
    return ancestors
  }
  const concealed = (element) => {
    const style = styleOf(element)
    return element instanceof view.SVGElement || style.display === 'none' || Number(style.opacity) === 0 ||
      style.contentVisibility === 'hidden' || (/^(?:absolute|fixed)$/.test(style.position) &&
      (/^rect\(0px, 0px, 0px, 0px\)$/.test(style.clip) || /^inset\(50%\)$/.test(style.clipPath)))
  }
  const visible = (element, ancestors) => styleOf(element).visibility === 'visible' && !ancestors.some(concealed)
  const outsideX = (rect, bounds) => rect.left < bounds.left - tolerance || rect.right > bounds.right + tolerance
  const outsideY = (rect, bounds) => rect.top < bounds.top - tolerance || rect.bottom > bounds.bottom + tolerance
  const boxes = new Map()
  const clientBox = (element) => {
    if (!boxes.has(element)) {
      const rect = element.getBoundingClientRect()
      const left = rect.left + element.clientLeft
      const top = rect.top + element.clientTop
      boxes.set(element, { left, top, right: left + element.clientWidth, bottom: top + element.clientHeight })
    }
    return boxes.get(element)
  }
  const normalize = (value) => value.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim()
  if (!visible(root, ancestorsOf(root)) || !root.getClientRects().length) {
    add(response ? 'hidden-response' : 'hidden-column')
    return [...problems.values()]
  }
  if (response && normalize(root.innerText ?? '') !== normalize(expected)) {
    add('wrong-text')
    return [...problems.values()]
  }
  if (!response && document.documentElement.scrollWidth > document.documentElement.clientWidth + tolerance) add('document-overflow')
  const column = response ? null : ancestorsOf(root).find((element) =>
    !['inline', 'contents'].includes(styleOf(element).display) && element.getClientRects().length)
  if (!response && !column) add('missing-column')
  const columnBounds = column && clientBox(column)
  const walker = document.createTreeWalker(root, view.NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  const wordRanges = (node, start, end) => {
    range.setStart(node, start)
    range.setEnd(node, end)
    return [...range.getClientRects()].filter(({ width, height }) => width > 0 && height > 0)
  }
  const wrongBreak = (node, { index, 0: word }, rects) => {
    if (rects.length < 2 || !rects.some((rect) => Math.abs(rect.top - rects[0].top) > tolerance)) return false
    let preceding
    let offset = index
    for (const letter of word) {
      const rect = wordRanges(node, offset, offset + letter.length).at(-1)
      offset += letter.length
      if (letter === '\u00ad' || letter === '-' || letter === '\u2010') {
        preceding = null
        continue
      }
      if (rect && preceding && Math.abs(rect.top - preceding.top) > tolerance) return true
      preceding = rect ?? preceding
    }
    return false
  }
  let hasText = false
  const representedText = []
  const responsePoints = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    const target = parent.closest('[id]') ?? parent
    const ancestors = ancestorsOf(parent)
    if (!visible(parent, ancestors)) continue
    const clippers = ancestors.filter((element) => element !== document.body && element !== document.documentElement &&
      (styleOf(element).overflowX !== 'visible' || styleOf(element).overflowY !== 'visible') && element.getClientRects().length)
    let renderedNode = false
    for (const { index, 0: word } of node.textContent.matchAll(/\S+/gu)) {
      for (const rect of wordRanges(node, index, index + word.length)) {
        hasText = renderedNode = true
        if (columnBounds && outsideX(rect, columnBounds)) add('column-overflow', target)
        if (response && (outsideX(rect, viewportBox) || outsideY(rect, viewportBox))) {
          add('outside-viewport')
        } else if (clippers.some((element) => {
          const bounds = clientBox(element)
          const style = styleOf(element)
          return style.overflowX !== 'visible' && outsideX(rect, bounds) || style.overflowY !== 'visible' && outsideY(rect, bounds)
        })) {
          add(response ? 'clipped-response' : 'clipped-text', response ? root : target)
        } else if (response) {
          responsePoints.push({ x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2, parent })
        }
      }
    }
    if (renderedNode) representedText.push(node.textContent)
    if (!response && /^(?:no|nb|nn)(?:-|$)/i.test(parent.closest('[lang]')?.lang ?? '')) {
      for (const part of node.textContent.matchAll(/\p{L}+(?:[\u00ad\u2010-]\p{L}+)*/gu)) {
        if (wrongBreak(node, part, wordRanges(node, part.index, part.index + part[0].length))) {
          add('norwegian-word-break', target, normalize(part[0]), 'advice')
        }
      }
    }
  }
  if (responsePoints.length) {
    const covered = ({ x, y, parent }) => {
      const top = document.elementFromPoint(x, y)
      return top && top !== parent && !top.contains(parent) && !parent.contains(top)
    }
    if (responsePoints.some(covered)) add('covered-response')
    else {
      const candidates = [...document.querySelectorAll('*')].filter((element) => {
        const style = styleOf(element)
        if (!element.style || style.pointerEvents !== 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) return false
        const { left, right, top, bottom } = element.getBoundingClientRect()
        return responsePoints.some(({ x, y }) => x >= left && x < right && y >= top && y < bottom)
      }).map((element) => [element, element.hasAttribute('style'),
        element.style.getPropertyValue('pointer-events'), element.style.getPropertyPriority('pointer-events')])
      try {
        for (const [element] of candidates) element.style.setProperty('pointer-events', 'auto', 'important')
        if (candidates.length && responsePoints.some(covered)) add('covered-response')
      } finally {
        for (const [element, hadStyle, value, priority] of candidates) {
          if (value) element.style.setProperty('pointer-events', value, priority)
          else element.style.removeProperty('pointer-events')
          if (!hadStyle && element.hasAttribute('style')) element.removeAttribute('style')
        }
      }
    }
  }
  if (response && (!hasText || !normalize(representedText.join('')).includes(normalize(expected)) &&
    !normalize(representedText.join(' ')).includes(normalize(expected)))) add('hidden-response')
  return [...problems.values()]
}
