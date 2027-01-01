import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, lstat } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { enforce, scan, ts } from './check-ui.mjs'

const root = process.cwd()
const config = JSON.parse(await readFile('components.json', 'utf8'))
const namespace = config.registries?.['@assembly']
const release = typeof namespace === 'string' && namespace.match(/\/r\/(v\d+\.\d+\.\d+)\/\{name\}\.json$/)?.[1]
if (!release || config.style !== 'base-nova' || config.tsx !== true || typeof config.rsc !== 'boolean' || config.iconLibrary !== 'tabler') {
  throw new Error('Use base-nova, TSX, Tabler and a pinned @assembly registry URL in components.json.')
}

const tsconfig = ts.readConfigFile('tsconfig.json', ts.sys.readFile)
if (tsconfig.error) throw new Error(ts.flattenDiagnosticMessageText(tsconfig.error.messageText, '\n'))
const { options } = ts.parseJsonConfigFileContent(tsconfig.config, ts.sys, root)

function insideProject(path) {
  const local = relative(root, path)
  if (!local || local === '..' || local.startsWith(`..${sep}`)) throw new Error(`Expected a path inside the project: ${path}`)
  return local.split(sep).join('/')
}

function aliasPath(alias) {
  if (typeof alias !== 'string') throw new Error('Missing shadcn alias in components.json.')
  const paths = options.paths ?? {}
  const match = Object.keys(paths)
    .filter((key) => key === alias || (key.endsWith('*') && alias.startsWith(key.slice(0, -1))))
    .sort((a, b) => Number(b === alias) - Number(a === alias) || b.length - a.length)[0]
  const targets = match && paths[match]
  if (targets?.length !== 1) throw new Error(`Expected one tsconfig paths target for ${alias}.`)
  const suffix = match === alias ? '' : alias.slice(match.length - 1)
  return insideProject(resolve(options.baseUrl ?? options.pathsBasePath ?? root, targets[0].replace('*', suffix)))
}

const uiDir = aliasPath(config.aliases.ui)
const componentsDir = aliasPath(config.aliases.components)

function installedPath(file) {
  if (file.type === 'registry:ui' && !file.target) return join(uiDir, basename(file.path))
  const prefix = file.target?.startsWith('@ui/') ? ['@ui/', uiDir]
    : file.target?.startsWith('@components/') ? ['@components/', componentsDir] : null
  if (!prefix) throw new Error(`Unsupported Assembly file target: ${file.path}`)
  return insideProject(resolve(root, prefix[1], file.target.slice(prefix[0].length)))
}

function installedSource(file, local) {
  if (!file.path.endsWith('.tsx')) return file.content
  let text = file.content
  const tree = ts.createSourceFile(local, text, ts.ScriptTarget.Latest, true)
  const edits = []
  for (const node of tree.statements) {
    if (!(ts.isImportDeclaration(node) || ts.isExportDeclaration(node))) continue
    const specifier = node.moduleSpecifier
    if (!specifier || !ts.isStringLiteral(specifier)) continue
    const name = specifier.text
    const alias = name === '@/lib/utils' ? config.aliases.utils
      : name.startsWith('@/components/ui/') ? `${config.aliases.ui}${name.slice('@/components/ui'.length)}` : name
    if (alias !== name) edits.push([specifier.getStart(tree) + 1, specifier.end - 1, alias])
  }
  for (const [start, end, alias] of edits.reverse()) text = text.slice(0, start) + alias + text.slice(end)
  return text
}

function matchesSource(file, local, actual) {
  const normalize = (text) => text.replace(/\r\n/g, '\n')
  const expected = normalize(installedSource(file, local))
  const source = normalize(actual)
  if (source === expected) return true
  return !config.rsc && file.path.endsWith('.tsx') && source === expected.replace(/^["']use client["'];?\n\n?/, '')
}

async function ordinaryFile(path) {
  const info = await lstat(path)
  if (!info.isFile()) throw new Error(`Expected a regular file: ${path}`)
  for (let dir = dirname(path); dir !== '.'; dir = dirname(dir)) {
    if (!(await lstat(dir)).isDirectory()) throw new Error(`Expected a regular directory: ${dir}`)
  }
  return readFile(path, 'utf8')
}

const items = process.argv.slice(2)
const uiFile = (name) => [`src/components/ui/${name}.tsx`, { type: 'registry:ui' }]
const known = new Map([
  'select', 'combobox', 'table-controls', 'button', 'input', 'dialog', 'csp-provider',
  'alert', 'card', 'badge', 'label', 'textarea', 'alert-dialog', 'menu', 'sheet', 'skeleton', 'popover', 'slider', 'tabs',
].map((name) => [name, [uiFile(name)]]))
known.set('interface-standard', ['portfolio.css', 'table-filter.css', 'navbar.mjs', 'check-interface.mjs'].map(name =>
  [`standard/${name}`, { type: 'registry:file', target: `@ui/${name}` }]))
known.set('picker-theme', [['src/styles/picker.css', { type: 'registry:file', target: '@ui/picker.css' }]])
known.set('list-controls', [
  ['src/components/assembly/list-controls.tsx', { type: 'registry:component', target: '@components/assembly/list-controls.tsx' }],
  uiFile('select'),
])
known.set('filter-combobox', [uiFile('filter-combobox'), uiFile('tabs'), uiFile('combobox'), uiFile('button')])
known.set('selection', [
  ['src/components/assembly/selection.tsx', { type: 'registry:component', target: '@components/assembly/selection.tsx' }],
  uiFile('table-controls'), uiFile('button'),
])
known.set('selection-filters', [
  ['src/components/assembly/selection-filters.tsx', { type: 'registry:component', target: '@components/assembly/selection-filters.tsx' }],
  uiFile('filter-combobox'), uiFile('tabs'), uiFile('combobox'), uiFile('menu'), uiFile('button'),
])
known.set('selection-comparison', [
  ['src/components/assembly/selection-comparison.tsx', { type: 'registry:component', target: '@components/assembly/selection-comparison.tsx' }],
])
const assemblyFile = name => [`src/components/assembly/${name}.tsx`, { type: 'registry:component', target: `@components/assembly/${name}.tsx` }]
known.set('data-table', [assemblyFile('data-table'), ...known.get('selection'), ...known.get('selection-filters')])
known.set('choice-fields', [uiFile('choice-fields'), ...known.get('label')])
known.set('fields', [assemblyFile('fields'), ...known.get('input'), ...known.get('label')])
known.set('page-states', [assemblyFile('page-states'), ...known.get('button'), ...known.get('dialog'), ...known.get('skeleton')])
known.set('explorer', [assemblyFile('explorer'), ...known.get('button')])
const license = ['docs/registry-license.md', { type: 'registry:file', target: '@ui/assembly-license.md' }]
if (!items.length || items.some((item) => !known.has(item))) {
  throw new Error(`Choose installed Assembly items: ${[...known.keys()].join(', ')}.`)
}

const approved = new Set()
for (const item of new Set(items)) {
  const snapshot = `.assembly/${release}/${item}.json`
  const payload = JSON.parse(await ordinaryFile(snapshot))
  const expected = new Map([...known.get(item), license])
  if (payload?.name !== item || !Array.isArray(payload.files) || payload.files.length !== expected.size || !payload.files.every((file) => {
    const spec = expected.get(file?.path)
    return spec && file.type === spec.type && file.target === spec.target && typeof file.content === 'string' && expected.delete(file.path)
  })) throw new Error(`Invalid frozen item inventory: ${snapshot}`)
  for (const file of payload.files) {
    const local = installedPath(file)
    const actual = await ordinaryFile(local).catch(() => { throw new Error(`Assembly source missing: ${local} (${release}/${item})`) })
    if (!matchesSource(file, local, actual)) {
      throw new Error(`Assembly source drift: ${local} (${release}/${item})`)
    }
    approved.add(local)
  }
}

const sources = []
const styles = []
if (enforce(await scan('.', { approved, uiDir, authoring: false }, (path, text) => sources.push([path, text]), (path, text) => styles.push([path, text])))) {
  if (typeof config.tailwind?.css !== 'string' || !config.tailwind.css || config.tailwind.config) {
    throw new Error('Set tailwind.css to a Tailwind 4 entry stylesheet in components.json and leave tailwind.config empty.')
  }
  const css = insideProject(resolve(root, config.tailwind.css))
  await ordinaryFile(css).catch(() => { throw new Error(`Expected a regular Tailwind entry stylesheet: ${css}`) })
  const optionalConfig = (path) => ordinaryFile(path).then(JSON.parse, (error) => {
    if (error.code !== 'ENOENT') throw error
  })
  const routes = await optionalConfig('assembly.routes.json')
  const reviews = await optionalConfig('assembly.controls.json')
  if (reviews !== undefined && (!reviews || typeof reviews !== 'object' || Array.isArray(reviews))) throw new Error('Expected a review map in assembly.controls.json')
  if (routes !== undefined && (!Array.isArray(routes) || !routes.length)) throw new Error('Expected an array of entry groups in assembly.routes.json')
  const checker = fileURLToPath(new URL('./assembly-check/shadcn-lint.mjs', import.meta.url))
  const lint = spawn(process.execPath, ['--import', checker, checker], { stdio: ['pipe', 'inherit', 'inherit'] })
  lint.stdin.on('error', (error) => { if (error.code !== 'EPIPE') lint.kill() })
  lint.stdin.end(JSON.stringify({ css, sources, styles, routes, reviews, paths: options.paths, base: options.baseUrl ?? options.pathsBasePath ?? root, approved: [...approved] }))
  const [code] = await once(lint, 'close')
  if (code !== 0) process.exitCode = 1
  else console.log(`Assembly ${release} source and UI checks passed.`)
}
