import { clickHerePattern, isClickHere, normalizeText } from './ui-text.mjs'

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export async function buttonLabelProblems(buttons) {
  const problems = []
  const visibleButtons = buttons.and(buttons.page().getByRole('button'))
  const count = await visibleButtons.count()
  for (let index = 0; index < count; index++) {
    const button = visibleButtons.nth(index)
    if (!await button.isVisible()) continue
    await button.scrollIntoViewIfNeeded()
    const geometry = await button.evaluate((element) => {
      const hidden = (node) => {
        const style = getComputedStyle(node)
        return node.hidden || node instanceof SVGElement || style.opacity === '0' || style.display === 'none' ||
          style.visibility !== 'visible' || style.position === 'absolute' && (style.clip !== 'auto' || style.clipPath !== 'none')
      }
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
      const rects = []
      let visibleText = ''
      let clipped = false
      const tolerance = 1.5
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const ancestors = []
        for (let parent = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement; parent; parent = parent.parentElement) {
          ancestors.push(parent)
          if (parent === element) break
        }
        if (ancestors.some(hidden)) continue
        if (node instanceof HTMLBRElement) visibleText += ' '
        if (node.nodeType !== Node.TEXT_NODE) continue
        if (node.textContent.trim() === '' || /[\p{L}\p{N}]/u.test(node.textContent)) visibleText += node.textContent
        for (const match of node.textContent.matchAll(/\S+/gu)) {
          const range = document.createRange()
          range.setStart(node, match.index)
          range.setEnd(node, match.index + match[0].length)
          for (const rect of range.getClientRects()) {
            if (!rect.width || !rect.height) continue
            rects.push(rect)
            if (rect.left < -tolerance || rect.right > document.documentElement.clientWidth + tolerance) clipped = true
            for (let parent = node.parentElement; parent; parent = parent.parentElement) {
              const style = getComputedStyle(parent)
              const bounds = parent.getBoundingClientRect()
              const outsideX = rect.left < bounds.left - tolerance || rect.right > bounds.right + tolerance
              const outsideY = rect.top < bounds.top - tolerance || rect.bottom > bounds.bottom + tolerance
              if ((parent === element || style.overflowX !== 'visible') && parent.clientWidth && outsideX ||
                (parent === element || style.overflowY !== 'visible') && parent.clientHeight && outsideY) clipped = true
            }
          }
        }
      }
      const lines = []
      for (const rect of rects.sort((a, b) => a.top - b.top)) {
        const line = lines.find((candidate) => rect.top < candidate.center && rect.bottom > candidate.center)
        if (!line) lines.push({ center: (rect.top + rect.bottom) / 2 })
      }
      return { visibleText, lines: lines.length, clipped, id: element.id || element.getAttribute('data-slot') }
    })
    const label = normalizeText(geometry.visibleText)
    const description = geometry.id ? `#${geometry.id}` : label || `button ${index + 1}`
    const named = await button.and(buttons.page().getByRole('button', { name: /\S/ })).count()
    if (!named) problems.push(`${description}: no accessible name`)
    else if (label && !await button.and(buttons.page().getByRole('button', { name: new RegExp(escapeRegex(label).replaceAll(' ', '\\s+'), 'i') })).count()) {
      problems.push(`${description}: accessible name does not include visible text ${JSON.stringify(label)}`)
    }
    const genericName = await button.and(buttons.page().getByRole('button', { name: clickHerePattern })).count()
    if (isClickHere(label) || genericName) problems.push(`${description}: replace “Click here” / “Klikk her” with the actual action`)
    if (label && geometry.lines !== 1) problems.push(`${description}: expected one visible line, found ${geometry.lines} (${label})`)
    if (geometry.clipped) problems.push(`${description}: clipped or overflowing button text (${label})`)
  }
  return problems
}
