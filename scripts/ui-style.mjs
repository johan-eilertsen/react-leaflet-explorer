import { createRequire } from 'node:module'

const require = createRequire(new URL('./assembly-check/package.json', import.meta.url))
const postcss = require('postcss')
const valueParser = require('postcss-value-parser')
const colorFunctions = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|device-cmyk|light-dark)$/i
const hex = /^#[\da-f]{3,8}$/i
const cssWide = /^(?:inherit|initial|unset|revert|revert-layer)$/i
const semanticColor = /^(?:currentcolor|transparent|none|context-fill|context-stroke)$/i
const spacingProperty = /^(?:(?:scroll-)?(?:margin|padding)(?:-.+)?|inset(?:-.+)?|(?:row-|column-)?gap|top|right|bottom|left|(?:min-|max-)?(?:width|height|inline-size|block-size)|flex-basis|grid-(?:template|auto)-(?:columns|rows)|column-width|border-spacing|outline-offset|text-(?:indent|underline-offset))$/i
const typeProperty = /^(?:font(?:-.+)?|line-height|letter-spacing|word-spacing)$/i
const colorProperty = /^(?:color|.*-color|fill|stroke|flood-color|lighting-color|stop-color|caret|accent-color)$/i
const colorShorthand = /^(?:background(?:-image)?|(?:box|text)-shadow|filter|(?:border(?:-(?:block|inline)(?:-(?:start|end))?|-(?:top|right|bottom|left))?|outline|text-decoration|column-rule))$/i
const palette = /^(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|mauve|olive|mist|taupe)-(?:\d{2,3})(?:\/.*)?$/
const pureScale = /^calc\((?:var\(--(?:spacing|text-[\w-]+)\)[\d\s.*+/()-]*|(?:100(?:%|[sdl]?v[whib])\s*-\s*)var\(--spacing\)[\d\s.*+/()-]*)\)$/i
const semanticWord = /^(?:0(?:\.0+)?|auto|none|normal|fit-content|max-content|min-content|stretch|subgrid|masonry|minmax|start|end|left|right|top|bottom|center|both|fill|fit|contain|cover|repeat|auto-fit|auto-fill|tabular-nums|lining-nums|oldstyle-nums|proportional-nums|slashed-zero|ordinal|diagonal-fractions|stacked-fractions)$/i
const geometry = /^(?:\d+(?:\.\d+)?|\.\d+)(?:%|fr|[sdl]?v[whib]|vmin|vmax)$/i
const themeLayer = /^(?:theme|tokens)(?:\.[\w-]+)?$/
const semanticToken = /^--_?[a-z][\w-]*$/i
const themeRoot = /^(?::root|html|\.dark|\.light|\.theme-[\w-]+|\[data-theme(?:\s*=[^\]]+)?\])(?:(?:\.(?:dark|light|theme-[\w-]+))|\[data-theme(?:\s*=[^\]]+)?\])*$/
const scopeRoot = /^(?:\.[\w-]+|#[\w-]+|\[data-[\w-]+(?:\s*=[^\]]+)?\])$/
const controlSlot = /\[\s*data-slot\s*[~|^$*]?=\s*(["']?)select-trigger\1(?:\s+[is])?\s*\]/i

function rawColor(nodes) {
  return nodes.some((node) => node.type === 'word' && hex.test(node.value) ||
    node.type === 'function' && (colorFunctions.test(node.value) || !/^url$/i.test(node.value) && rawColor(node.nodes)))
}

function semanticVariable(nodes, validate) {
  const [name, separator, ...fallback] = nodes.filter((node) => !['space', 'comment'].includes(node.type))
  return name?.type === 'word' && semanticToken.test(name.value) &&
    (!separator || separator.type === 'div' && separator.value === ',' && fallback.length && validate(fallback))
}

function semanticColorValue(nodes) {
  const parts = nodes.filter((node) => !['space', 'comment'].includes(node.type))
  return parts.length === 1 && (parts[0].type === 'word' && (semanticColor.test(parts[0].value) || cssWide.test(parts[0].value)) ||
    parts[0].type === 'function' && (/^var$/i.test(parts[0].value) && semanticVariable(parts[0].nodes, semanticColorValue) ||
      /^color-mix$/i.test(parts[0].value) && semanticMix(parts[0].nodes) || /^url$/i.test(parts[0].value) && /^#[\w-]+$/.test(valueParser.stringify(parts[0].nodes))))
}

function semanticMix(nodes) {
  const groups = [[]]
  for (const node of nodes) {
    if (node.type === 'div' && node.value === ',') groups.push([])
    else if (!['space', 'comment'].includes(node.type)) groups.at(-1).push(node)
  }
  return groups.length === 3 && /^in(?:srgb(?:-linear)?|display-p3|oklab|oklch|lab|lch|hsl|hwb|xyz(?:-d[56]5)?)$/i.test(groups[0].map(({ value }) => value).join('')) &&
    groups.slice(1).every((group) => semanticColorValue(group.filter((node) => node.type !== 'word' || !/^\d+(?:\.\d+)?%$/.test(node.value))))
}

function semanticMetric(nodes, category, operations = false) {
  return nodes.every((node) => {
    if (['space', 'comment'].includes(node.type)) return true
    if (node.type === 'div') return node.value === ',' || operations || category === 'typography' && node.value === '/'
    if (node.type === 'word') {
      return cssWide.test(node.value) || semanticWord.test(node.value) ||
        category === 'size' && geometry.test(node.value) || operations && /^[\d.*+/-]+$/.test(node.value) ||
        operations && category === 'size' && /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:%|fr|[sdl]?v[whib]|vmin|vmax)$/i.test(node.value)
    }
    if (node.type !== 'function') return false
    if (/^var$/i.test(node.value)) return semanticVariable(node.nodes, (fallback) => semanticMetric(fallback, category))
    if (pureScale.test(valueParser.stringify(node))) return true
    if (/^(?:calc|min|max|clamp|minmax|fit-content|repeat)$/i.test(node.value)) {
      return (category === 'size' || node.nodes.some((part) => part.type === 'function' && /^(?:var|calc|min|max|clamp)$/.test(part.value))) && semanticMetric(node.nodes, category, true)
    }
    return false
  })
}

function semanticPaint(nodes) {
  return nodes.every((node) => {
    if (['space', 'comment', 'div'].includes(node.type)) return true
    if (node.type === 'word') return semanticColor.test(node.value) || cssWide.test(node.value) ||
      /^(?:auto|normal|solid|dashed|dotted|double|groove|ridge|inset|outset|hidden|thin|medium|thick|repeat(?:-[xy])?|no-repeat|space|round|fixed|local|scroll|left|center|right|top|bottom|cover|contain|padding-box|border-box|content-box|text|underline|overline|line-through|wavy|from-font|to|at|circle|ellipse|closest-side|closest-corner|farthest-side|farthest-corner|rgb|in\s+oklch)$/i.test(node.value) ||
      /^-?(?:\d*\.)?\d+(?:px|rem|em|%|deg|turn)?$/i.test(node.value)
    if (node.type !== 'function') return false
    if (/^url$/i.test(node.value)) return !/data:[^)]*svg/i.test(node.nodes.map(({ value }) => value).join(''))
    if (/^var$/i.test(node.value)) return semanticVariable(node.nodes, semanticPaint)
    if (/^color-mix$/i.test(node.value)) return semanticMix(node.nodes)
    return /^(?:(?:repeating-)?(?:linear|radial|conic)-gradient|drop-shadow|calc|min|max|clamp)$/i.test(node.value) && semanticPaint(node.nodes)
  })
}

export function colorViolation(value) {
  return !semanticColorValue(valueParser(value).nodes)
}

function valueViolation(property, value) {
  const nodes = valueParser(value).nodes
  if (rawColor(nodes)) return 'color'
  if (colorProperty.test(property) && !semanticColorValue(nodes) || colorShorthand.test(property) && !semanticPaint(nodes)) return 'color'
  if (typeProperty.test(property) && !semanticMetric(nodes, 'typography')) return 'typography'
  if (spacingProperty.test(property)) {
    const size = /(?:size|width|height|basis|grid-)/i.test(property)
    if (!semanticMetric(nodes, size ? 'size' : 'spacing')) return 'spacing'
  }
}

function themeDefinition(node) {
  const parent = node.parent
  if (!semanticToken.test(node.prop)) return false
  if (parent.type === 'atrule' && parent.name === 'theme') return true
  if (parent.type !== 'rule') return false
  const hasThemeLayer = parent.parent?.type === 'atrule' && parent.parent.name === 'layer' && themeLayer.test(parent.parent.params)
  return parent.selectors.every((selector) => themeRoot.test(selector) || hasThemeLayer && scopeRoot.test(selector)) &&
    parent.nodes.every((child) => child.type === 'comment' || child.type === 'decl' && (semanticToken.test(child.prop) || child.prop === 'color-scheme'))
}

export function cssDiagnostics(text) {
  let root
  try { root = postcss.parse(text) } catch (error) { return [`${error.line ?? 1}: invalid CSS: ${error.reason ?? error.message}`] }
  const violations = []
  const report = (node, message) => violations.push(`${node.source.start.line}: ${message}`)
  root.walkRules((rule) => {
    if (controlSlot.test(rule.selector)) report(rule, 'do not target the SelectTrigger slot; use shared theme tokens')
  })
  root.walkDecls((node) => {
    if (themeDefinition(node) || node.parent?.type === 'atrule' && node.parent.name === 'font-face' && /^(?:font-.+|src|unicode-range|size-adjust|[\w-]+-override)$/.test(node.prop)) return
    if (node.prop.startsWith('--')) {
      const value = valueParser(node.value).nodes
      if (!value.every((part) => ['space', 'comment'].includes(part.type) || part.type === 'function' && part.value === 'var' && semanticVariable(part.nodes, () => false))) {
        report(node, `define ${node.prop} in a theme root or reference a semantic token`)
      }
      return
    }
    if (/^background-position(?:-[xy])?$/.test(node.prop) && !semanticMetric(valueParser(node.value).nodes, 'size')) {
      report(node, `unapproved CSS spacing: ${node.prop}; use a semantic token or the shared scale`)
      return
    }
    const category = valueViolation(node.prop, node.value)
    if (category) report(node, `unapproved CSS ${category}: ${node.prop}; use a semantic token or the shared scale`)
  })
  root.walkAtRules('apply', (node) => {
    for (const message of classDiagnostics(node.params)) report(node, message)
  })
  return violations
}

function splitClasses(text, separator) {
  const result = []
  let start = 0
  let depth = 0
  let quote = ''
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === '\\') { index++; continue }
    if (quote) { if (char === quote) quote = ''; continue }
    if (depth && (char === '"' || char === "'")) { quote = char; continue }
    if (char === '[' || char === '(') depth++
    else if (char === ']' || char === ')') depth--
    else if (!depth && separator.test(char)) { result.push(text.slice(start, index)); start = index + 1 }
  }
  result.push(text.slice(start))
  return result.filter(Boolean)
}

const spacingClass = /^(?:[mp][trblxyse]?|gap(?:-[xy])?|space-[xy]|size|(?:min-|max-)?[wh]|inset(?:-[xy])?|top|right|bottom|left|start|end|basis|grid-(?:cols|rows)|auto-(?:cols|rows)|scroll-[mp][trblxyse]?|indent|underline-offset|translate(?:-[xyz])?)$/
const paintClass = /^(?:(?:inset-)?ring(?:-offset)?|bg|text|(?:inset-)?shadow|drop-shadow|fill|stroke|border(?:-[xytrblse])?|outline|decoration|accent|caret|from|via|to|divide(?:-[xy])?|gradient-(?:from|via|to))$/
const typeClass = /^(?:font(?:-stretch)?|leading|tracking|text)$/
const dimensionHint = /^(?:length|size|number):/

export function classDiagnostics(text) {
  const violations = new Set()
  const report = (category, utility) => violations.add(`use semantic tokens or the shared scale instead of local ${category} overrides (${utility})`)
  for (const token of splitClasses(text, /\s/)) {
    const utility = splitClasses(token, /:/).at(-1).replace(/^[!-]+|!$/g, '')
    const arbitrary = /^([\w-]+)-([[(])(.*)[\])](?:\/(.*))?$/.exec(utility)
    const property = /^\[([\w-]+):(.*)\]$/.exec(utility)
    if (property) {
      const [, name, raw] = property
      const value = raw.replaceAll('_', ' ')
      const category = name.startsWith('--') && !/^var\(--[\w-]+\)$/.test(value) ? 'token' : valueViolation(name, value)
      if (category) report(category, token)
      continue
    }
    if (arbitrary) {
      const [, prefix, opener, raw, modifier] = arbitrary
      let value = raw.replaceAll('_', ' ').replace(/^(?:length|size|number|color|family-name):/, '')
      if (opener === '(' && /^--_?[a-z][\w-]*$/i.test(value)) value = `var(${value})`
      const nodes = valueParser(value).nodes
      if (rawColor(nodes)) report('color', token)
      else if (spacingClass.test(prefix) && (!semanticMetric(nodes, /^(?:size|(?:min-|max-)?[wh]|basis|grid-|auto-)/.test(prefix) ? 'size' : 'spacing') || modifier)) report('spacing', token)
      else if (typeClass.test(prefix) && (prefix !== 'text' || dimensionHint.test(raw) || /^(?:[-+.\d]|calc\(|clamp\(|min\(|max\()/.test(value) && !/^var/.test(value))) {
        if (!semanticMetric(nodes, 'typography') || modifier) report('typography', token)
      } else if (paintClass.test(prefix) && !semanticColorValue(nodes) &&
        !(prefix === 'bg' && semanticPaint(nodes)) &&
        !(/^(?:stroke|border|outline|ring|decoration)$/.test(prefix) && /^(?:\d*\.)?\d+(?:px)?$/.test(value))) report('color', token)
      else if (prefix === 'text' && modifier && !/^\d+(?:\.\d+)?$/.test(modifier)) report('typography', token)
      continue
    }
    const match = /^(.+?)-((?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|mauve|olive|mist|taupe)-\d{2,3}(?:\/.*)?|(?:white|black)(?:\/.*)?)$/.exec(utility)
    if (match && paintClass.test(match[1]) && (palette.test(match[2]) || /^(?:white|black)/.test(match[2]))) report('color', token)
    const [base, modifier] = splitClasses(utility, /\//)
    if (modifier && /^\[|^\(/.test(modifier)) report(base.startsWith('text-') ? 'typography' : 'color', token)
    if (/^space-[xy]-/.test(utility)) report('spacing', token)
  }
  return [...violations]
}
