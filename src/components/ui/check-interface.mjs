export async function checkInterface(page, { filters, theme = true, roles = {}, tables } = {}) {
  if (!Number.isSafeInteger(filters) || filters < 0) throw new Error('Specify the expected filter count')
  const failures = await page.evaluate(({ filters, theme, roles, tables }) => {
    const errors = []
    const visible = node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible'
    const all = (selector, parent = document) => Array.from(parent.querySelectorAll(selector)).filter(visible)
    const slot = (key, parent) => all(`[data-slot="table-filter${key}"]`, parent)
    const groups = slot('')
    if (groups.length !== filters) errors.push('filter-count')
    if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('page-overflow')
    if (matchMedia('(width < 48rem), (any-pointer: coarse)').matches) {
      const fields = all('input, textarea, select, [contenteditable="true"]').filter(node =>
        !node.matches(':disabled, [readonly], [aria-hidden="true"]') &&
        (node.tagName !== 'INPUT' || /^(text|search|email|password|url|tel|number|date|time|datetime-local|month|week)$/.test(node.type)))
      if (fields.some(node => parseFloat(getComputedStyle(node).fontSize) < 16)) errors.push('mobile-input-size')
    }
    if (tables !== undefined) {
      const collections = all('[data-slot="data-table"],[data-filterable="true"]')
      if (collections.length !== tables || collections.some(node => slot('', node).length !== 1)) errors.push('table-coverage')
    }
    for (const group of all('[data-slot="control-group"]')) {
      const row = Array.from(group.children).filter(visible).map(e => e.getBoundingClientRect())
      if (row.some(rect => Math.abs(rect.height - row[0].height) > 1 || Math.abs(rect.top - row[0].top) > 1)) errors.push('control-row')
    }
    for (const box of all('[role="listbox"]')) {
      const rect = box.getBoundingClientRect()
      if (rect.left < -1 || rect.right > innerWidth + 1 || rect.top < -1 || rect.bottom > innerHeight + 1) errors.push('popup-bounds')
    }
    if (theme) {
      const root = getComputedStyle(document.documentElement)
      for (const [name, expected] of Object.entries(roles)) {
        const actual = root.getPropertyValue('--' + name).trim()
        if (!actual || actual !== expected) errors.push('unexpected-' + name)
      }
      for (const token of ['background', 'foreground', 'primary', 'primary-foreground', 'border', 'ring', 'font-mono', 'control-height']) {
        const value = root.getPropertyValue('--' + token).trim()
        if (!value || (token !== 'font-mono' && !CSS.supports(token === 'control-height' ? 'height' : 'color', value))) {
          errors.push('theme-' + token)
        }
      }
    }
    if (all('[data-slot="filter-dialog"], [data-slot="table-filter-dialog"], [data-slot="table-filter"] [aria-haspopup="dialog"]:not([data-slot="table-filter-overflow"])').length) {
      errors.push('competing-filter')
    }
    for (const trigger of slot('-overflow')) {
      if (trigger.getAttribute('aria-expanded') !== 'true') continue
      const popover = document.getElementById(trigger.getAttribute('aria-controls'))
      if (!popover || !visible(popover)) errors.push('missing-overflow')
      if (popover?.querySelector('[role="combobox"],[role="listbox"],[data-slot="table-filter"],input[type="search"]')) errors.push('competing-filter')
    }
    for (const group of groups) {
      const fields = slot('-combobox', group)
      const triggers = slot('-overflow', group)
      const inputs = all('[role="combobox"]', group)
      if (fields.length !== 1 || inputs.length !== 1 || !fields[0].contains(inputs[0])) {
        errors.push('single-combobox')
        continue
      }
      const painted = all('[data-slot="filter-combobox"]', fields[0])
      if (painted.length > 1) errors.push('single-combobox')
      const rect = (painted[0] ?? fields[0]).getBoundingClientRect()
      if (rect.width < 44 || rect.left < -1 || rect.right > innerWidth + 1 || group.scrollWidth > group.clientWidth + 1) errors.push('field-bounds')
      if (triggers.length !== 1 || !triggers[0].matches('button, [role="button"]')) {
        errors.push('overflow-button')
      } else {
        const button = triggers[0].getBoundingClientRect()
        if (Math.abs(rect.height - button.height) > 1 || Math.abs(rect.top - button.top) > 1 ||
          button.left < rect.right - 1 || button.right > innerWidth + 1) errors.push('filter-row')
      }
      const count = slot('-count', group)
      const reset = slot('-reset', group)
      if (count.length > 1 || reset.length > 1) errors.push('duplicate-status')
      if (count.length && reset.length) {
        const a = count[0].getBoundingClientRect()
        const b = reset[0].getBoundingClientRect()
        if (getComputedStyle(count[0]).fontSize !== getComputedStyle(reset[0]).fontSize ||
          Math.min(a.top, b.top) < rect.bottom - 1 || Math.max(a.top, b.top) >= Math.min(a.bottom, b.bottom)) errors.push('status-row')
      }
    }
    return errors
  }, { filters, theme, roles, tables })
  if (failures.length) throw new Error('Interface check failed (' + failures.join(', ') + ')')
}
