import { readFile, writeFile } from 'node:fs/promises'
import { readFileSync as readFileFromDisk } from 'node:fs'
import { createRequire as nodeCreateRequire, registerHooks } from 'node:module'
import { dirname, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isMainThread } from 'node:worker_threads'
import postcss from 'postcss'
import ts from 'typescript'
import selectorParser from 'postcss-selector-parser'

const require = nodeCreateRequire(import.meta.url)
const pluginURL = pathToFileURL(require.resolve('@shadcn/lint')).href
const workerURL = new URL('./tailwind-worker.js', pluginURL).href
const workerHelpers = new URL('./similar.js', workerURL).href
const pinnedCn = nodeCreateRequire(pluginURL).resolve('cn/config')
const pinnedParser = require.resolve('@typescript-eslint/parser')
let entryForLint

export function createRequire(from) {
  const load = (id) => {
    if (isMainThread && (id === pinnedCn || from === pluginURL && id === '@typescript-eslint/parser')) {
      return require(id === pinnedCn ? pinnedCn : pinnedParser)
    }
    throw new Error(`Assembly lint does not load project modules: ${id}`)
  }
  load.resolve = (id) => {
    if (isMainThread && id === 'cn/config') return pinnedCn
    if (!isMainThread && id === 'tailwindcss') return import.meta.filename
    throw new Error(`Assembly lint does not resolve project modules: ${id}`)
  }
  return load
}

export * from 'node:fs'
export function readFileSync(path, ...options) {
  return entryForLint?.path === path ? entryForLint.text : readFileFromDisk(path, ...options)
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'node:module' && (context.parentURL === pluginURL || context.parentURL === workerURL) ||
      specifier === 'node:fs' && context.parentURL === workerHelpers) {
      return nextResolve(import.meta.url, context)
    }
    if (!isMainThread && context.parentURL === workerURL &&
      !specifier.startsWith('node:') && new URL(specifier, workerURL).href !== workerHelpers && specifier !== import.meta.url) {
      throw new Error(`Assembly Tailwind does not load project modules: ${specifier}`)
    }
    return nextResolve(specifier, context)
  },
})

export async function __unstable__loadDesignSystem(css, options) {
  const { __unstable__loadDesignSystem: load } = await import('tailwindcss')
  return load(css, {
    ...options,
    loadModule(id) { throw new Error(`Assembly Tailwind does not load project modules: ${id}`) },
  })
}

const files = ['**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}']
const ruleNames = ['no-restyle', 'no-raw-colors', 'no-arbitrary-values', 'no-inline-styles', 'no-unknown-classes', 'require-static-classes']
const restyleAdvice = new Set(['declaredClass', 'unclassifiedClass', 'appearanceClassViaWrapper', 'spacingClassViaWrapperWithSizes', 'spacingClassViaWrapperNoSizes'])

function deliberateOverride(finding, lines) {
  if (finding.message.startsWith('"bg-transparent" is not allowed on <Alert>:')) return true
  if (!/^"py-(?:1|4)" is not allowed on <Button>:/.test(finding.message) || finding.line !== finding.endLine) return false
  const literal = lines[finding.line - 1]?.slice(finding.column - 1, finding.endColumn - 1)
  return /(?:^|["'`\s])h-auto(?:["'`\s]|$)/.test(literal ?? '')
}

function classify(finding, lines) {
  const { ruleId, messageId, fatal, message } = finding
  const rule = ruleId?.replace('shadcn/', '')
  if (fatal || rule && !messageId || !rule && !message.includes('has no effect')) return { hard: true, message }
  if (rule === 'no-inline-styles') return { hard: true, message }
  if (rule === 'no-unknown-classes') {
    const token = reportedClass(message)
    return { hard: false, message: `${token ? `"${token}" is` : 'This class is'} not recognized by Tailwind. Check whether it comes from local CSS before changing it.` }
  }
  if (rule === 'no-restyle') {
    const [summary] = message.split(/ (?:Use|Add|For space|Fix the spelling)\b/)
    const deliberate = deliberateOverride(finding, lines)
    const hard = !deliberate && !restyleAdvice.has(messageId)
    const wording = hard ? `${summary} Use the published component props or put layout on a wrapper.`
      : deliberate ? `${summary} If this override is intentional, verify the result in the browser.` : summary
    return { hard, message: wording }
  }
  return { hard: false, message }
}

function stylesheetIndex(styles, approved) {
  const classes = new Map()
  const controls = []
  const imports = new Map()
  for (const [file, text] of styles) {
    const root = postcss.parse(text, { from: file })
    const dependencies = []
    root.walkAtRules('import', ({ params }) => {
      const path = /^(?:url\(\s*)?["']([^"']+)["']/.exec(params)?.[1]
      if (path) dependencies.push(path)
    })
    imports.set(file, dependencies)
    if (file.endsWith('.module.css')) continue
    root.walkRules((rule) => {
      const declarations = rule.nodes.filter((node) => node.type === 'decl' || node.name === 'apply')
      if (!declarations.length) return
      let tree
      try { tree = selectorParser().astSync(rule.selector) } catch { return }
      tree.walkClasses((node) => {
        if (node.parent?.parent?.type !== 'root') return
        if (!classes.has(node.value)) classes.set(node.value, new Set())
        classes.get(node.value).add(file)
      })
      if (approved.has(file)) return
      for (const selector of tree.nodes) {
        let target = false
        selector.walk((node) => {
          if (node.type === 'tag' && /^(button|textarea|input|select|dialog)$/.test(node.value) ||
            node.type === 'attribute' && ['data-slot', 'data-assembly-picker'].includes(node.attribute)) target = true
        })
        if (target) controls.push({ file, line: rule.source.start.line, selector: selector.toString().trim(),
          declarations: declarations.map((node) => node.toString()) })
      }
    })
  }
  return { classes, controls, imports }
}

function entryStyles(routes, sources, imports, paths = {}, base) {
  if (!routes) return null
  const files = new Map(sources)
  const scopes = new Map()
  const resolveImport = (file, name) => {
    const candidates = []
    if (name.startsWith('.')) candidates.push(resolve(dirname(file), name))
    else for (const [pattern, targets] of Object.entries(paths)) {
      const [prefix, suffix = ''] = pattern.split('*')
      if (pattern !== name && !(pattern.includes('*') && name.startsWith(prefix) && name.endsWith(suffix))) continue
      for (const path of targets) candidates.push(resolve(base, path.replace('*', name.slice(prefix.length, name.length - suffix.length))))
    }
    for (const candidate of candidates) {
      const path = relative(process.cwd(), candidate).split(sep).join('/')
      for (const ext of ['', '.tsx', '.ts', '.jsx', '.js', '.mjs', '/index.tsx', '/index.ts', '/index.jsx', '/index.js']) {
        if (files.has(path + ext) || imports.has(path + ext)) return path + ext
      }
    }
  }
  function links(path) {
    if (imports.has(path)) return imports.get(path)
    const ast = ts.createSourceFile(path, files.get(path), ts.ScriptTarget.Latest)
    const names = []
    for (const node of ast.statements) {
      if ((ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly || ts.isExportDeclaration(node) && !node.isTypeOnly)
        && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) names.push(node.moduleSpecifier.text)
    }
    imports.set(path, names)
    return names
  }
  for (const group of routes) {
    if (!Array.isArray(group) || !group.length || group.some((path) => !files.has(path))) {
      throw new Error('Unknown source entry in assembly.routes.json: ' + JSON.stringify(group))
    }
    const seen = new Set(group)
    for (const file of seen) {
      for (const name of links(file)) {
        const path = resolveImport(file, name)
        if (path) seen.add(path)
      }
    }
    for (const file of seen) {
      if (!files.has(file)) continue
      if (!scopes.has(file)) scopes.set(file, [])
      scopes.get(file).push({ entry: group[0], seen })
    }
  }
  return scopes
}

async function run({ css, sources, styles = [], routes, reviews, paths, base, approved = [] }) {
  const { classes, controls, imports } = stylesheetIndex(styles, new Set(approved))
  const scopes = entryStyles(routes, sources, imports, paths, base)
  const findings = []
  const matched = new Map()
  const stylesheet = postcss.parse(await readFile(css, 'utf8'), { from: css })
  const utilities = stylesheet.nodes.filter(({ type, name, params, nodes }) =>
    type === 'atrule' && name === 'tailwind' && params === 'utilities' && !nodes)
  if (utilities.length) {
    for (const directive of utilities) directive.replaceWith(postcss.atRule({ name: 'import', params: '"tailwindcss/utilities.css"' }))
    entryForLint = { path: resolve(css), text: stylesheet.toString() }
  }
  const [{ Linter }, parser, { plugin, project }] = await Promise.all([
    import('eslint'), import('@typescript-eslint/parser'), import('@shadcn/lint'),
  ])
  const cwd = process.cwd()
  const linter = new Linter({ cwd })
  const rules = Object.fromEntries(ruleNames.map((name) => [`shadcn/${name}`, 'error']))
  rules['shadcn/no-restyle'] = ['error', {
    allow: ['layout'],
    contracts: [{ pattern: '^AlertDescription$', allow: ['layout', 'gap-*'] }],
  }]
  const config = [{
    files,
    languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { shadcn: plugin },
    rules,
  }]
  const warnings = new Set()
  const warn = console.warn
  console.warn = (message, ...details) => {
    if (typeof message === 'string' && message.startsWith('[@shadcn/lint]')) warnings.add(message)
    else warn(message, ...details)
  }
  const problems = new Set()
  const advice = new Set()
  const verify = (text, filename) => linter.verify(text, config, { filename, allowInlineConfig: false })
  try {
    const probeFile = resolve(cwd, 'assembly-tailwind-check.tsx')
    const probeClass = 'assembly-unrecognized-variant-92ce:p-4'
    const probe = verify(`<div className="${probeClass}" />`, probeFile)
    if (!probe.some(({ ruleId, message }) => ruleId === 'shadcn/no-unknown-classes' && message.includes(probeClass)) ||
      project.themeFileFor(probeFile) !== resolve(cwd, css)) {
      problems.add(`${css}: expected a working Tailwind 4 design system for @shadcn/lint.`)
    }
    for (const [path, text] of sources) {
      const filename = resolve(cwd, path)
      if (project.projectFor(filename)?.file !== resolve(cwd, 'components.json')) {
        problems.add(`${path}: expected the same root components.json for all checked sources.`)
        continue
      }
      const messages = verify(text, filename)
      const lines = text.split(/\r?\n/)
      for (const finding of messages) {
        const { message, hard } = classify(finding, lines)
        const rule = finding.ruleId ?? 'eslint'
        const record = { path, rule, line: finding.line, column: finding.column, message: finding.message,
          messageId: finding.messageId, severity: finding.severity }
        findings.push(record)
        const unknown = rule === 'shadcn/no-unknown-classes'
        if (unknown) {
          const candidates = [...(classes.get(reportedClass(finding.message)) ?? [])]
          const entries = scopes?.get(path) ?? []
          record.styles = candidates
          record.missing = entries.filter(({ seen }) => !candidates.some((style) => seen.has(style))).map(({ entry }) => entry)
          record.local = entries.length > 0 && !record.missing.length
          if (record.local) {
            matched.set(path, (matched.get(path) ?? 0) + 1)
            if (process.env.ASSEMBLY_LINT_VERBOSE !== '1') continue
          }
        }
        const fail = hard || (unknown && scopes && !record.local)
        const location = fail && unknown ? ' Missing CSS in ' + (record.missing.join(', ') || 'an unregistered entry') + '.' : ''
        const entry = path + ':' + (finding.line ?? 1) + ':' + (finding.column ?? 1) + ': ' +
          (fail ? '' : 'advice: ') + '[' + rule + '] ' + message + location
        if (fail) problems.add(entry)
        else advice.add(entry)
      }
    }
  } finally {
    console.warn = warn
  }
  for (const item of controls) {
    const { file, line, selector, declarations } = item
    const key = selector + ' { ' + declarations.join('; ') + ' }'
    if (reviews && Object.hasOwn(reviews, file)) {
      const reason = reviews[file]?.[key]
      if (typeof reason !== 'string' || !reason.trim()) problems.add(file + ':' + line + ' [control CSS] review ' + key)
      else item.review = reason
    }
  }
  for (const file of Object.keys(reviews ?? {})) {
    if (!styles.some(([path]) => path === file)) problems.add('Unknown stylesheet in assembly.controls.json: ' + file)
  }
  if (process.env.ASSEMBLY_LINT_REPORT) {
    await writeFile(process.env.ASSEMBLY_LINT_REPORT, JSON.stringify({ findings, controls }, null, 2) + '\n')
  }
  if (controls.length) {
    warn('Assembly: ' + controls.length + ' local control selectors to review. Set ASSEMBLY_LINT_REPORT to a JSON output path for details.')
    if (process.env.ASSEMBLY_LINT_VERBOSE === '1') for (const item of controls) warn(item.file + ':' + item.line + ' [control CSS] ' + item.selector)
  }
  for (const message of advice) warn(message)
  if (matched.size) {
    const count = [...matched.values()].reduce((a, b) => a + b, 0)
    warn(`Assembly: ${count} Tailwind-unknown occurrences in ${matched.size} files match local CSS selectors. Verify stylesheet loading. Set ASSEMBLY_LINT_VERBOSE=1 for locations.`)
  }
  for (const message of [...warnings, ...problems]) console.error(message)
  return warnings.size || problems.size ? 1 : 0
}

const reportedClass = (message) => /^"([^"]+)"/.exec(message)?.[1]

async function main() {
  let input = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) input += chunk
  return run(JSON.parse(input))
}

if (isMainThread && process.argv[1] === import.meta.filename) {
  process.exitCode = 1
  main().then((code) => { process.exitCode = code }, (error) => { console.error(error) })
}
