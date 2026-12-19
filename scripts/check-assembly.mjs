import { readFile, lstat } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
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
known.set('list-controls', [
  ['src/components/assembly/list-controls.tsx', { type: 'registry:component', target: '@components/assembly/list-controls.tsx' }],
  uiFile('select'),
])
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

if (enforce(await scan('.', { approved, uiDir, authoring: false }))) console.log(`Assembly ${release} source and UI checks passed.`)
