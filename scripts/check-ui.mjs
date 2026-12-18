import { readFile, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ts = createRequire(new URL('./assembly-check/package.json', import.meta.url))('typescript')
if (ts.version !== '6.0.3') throw new Error('Install the isolated parser: npm ci --prefix scripts/assembly-check --strict-peer-deps')

const catalogPrimitives = new Set(['badge.tsx', 'button.tsx', 'combobox.tsx', 'csp-provider.tsx', 'dialog.tsx', 'input.tsx', 'select.tsx', 'table-controls.tsx'].map((file) => `src/components/ui/${file}`))
const ignoredDirectories = new Set(['.git', '.next', '.registry-build', '.turbo', '.vite', 'coverage', 'dist', 'node_modules', 'out', 'playwright-report', 'test-results'])
export const sourceFile = /\.(?:[cm]?[jt]s|[jt]sx|css)$/
const nativeFields = /^(input|select|textarea|option|optgroup|datalist)$/
const primitiveLibraries = /^(@base-ui\/react(?:\/|$)|@radix-ui\/|radix-ui(?:\/|$)|cmdk(?:\/|$))/
const arbitrarySpacing = /(?:^|:)(?:-?(?:[mp][trblxyse]?|gap(?:-[xy])?|space-[xy]|size|(?:min-|max-)?[wh]|inset(?:-[xy])?|top|right|bottom|left|start|end)-[\[(]|\[(?:margin|padding|gap|inset|(?:min-|max-)?(?:width|height))[^:]*:)/
const overlaySpacing = /(?:^|:)-?space-[xy]-/
const layoutProperties = /(?:^|(?<=[;{]))\s*((?:margin|padding|inset)(?:-[\w-]+)?|(?:row-|column-)?gap|top|right|bottom|left)\s*:\s*([^;{}]+)/gim
const selectTriggerSlotSelector = /\[\s*data-slot\s*[~|^$*]?=\s*(["']?)select-trigger\1(?:\s+[is])?\s*\][^{};]*\{/i
const selectTriggerLayouts = new Set(['w-full', 'min-w-max w-full'])

export function uiViolations(path, text, { approved = catalogPrimitives, uiDir = 'src/components/ui' } = {}) {
  if (approved.has(path)) return []
  if (path.startsWith(`${uiDir}/`) && !path.endsWith('.css')) return ['unapproved UI primitive']
  if (path.endsWith('.css')) {
    const css = text.replace(/\/\*[\s\S]*?\*\//g, '')
    if (selectTriggerSlotSelector.test(css)) return ['do not target the SelectTrigger slot; use shared theme tokens']
    return [...css.matchAll(layoutProperties)].flatMap(([, property, value]) =>
      value.trim().replace(/\s*!important\s*$/i, '').split(/\s+(?![^()]*\))/).every((part) => /^(?:0|auto|inherit|var\(--[\w-]+\)|calc\(var\(--spacing\) \* \d+(?:\.\d+)?\))$/.test(part))
        ? [] : [`unapproved CSS spacing: ${property}`])
  }
  const tree = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  const selectTriggerNames = new Set(['SelectTrigger'])
  for (const node of tree.statements) {
    if (!ts.isImportDeclaration(node)) continue
    const bindings = node.importClause?.namedBindings
    if (!bindings || !ts.isNamedImports(bindings)) continue
    for (const entry of bindings.elements) {
      if ((entry.propertyName ?? entry.name).text === 'SelectTrigger') selectTriggerNames.add(entry.name.text)
    }
  }
  const violations = []
  const report = (node, message) => {
    const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree))
    violations.push(`${line + 1}: ${message}`)
  }
  const checkClasses = (root) => {
    const inspect = (node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateLiteralToken(node)) {
        if (node.text.split(/\s+/).some((part) => arbitrarySpacing.test(part) || overlaySpacing.test(part))) {
          report(node, 'use shared spacing tokens instead of local spacing overrides')
        }
      }
      ts.forEachChild(node, inspect)
    }
    if (root) inspect(root)
  }
  const checkSelectTrigger = (attributes) => {
    for (const attr of attributes.properties) {
      if (ts.isJsxSpreadAttribute(attr)) {
        report(attr, 'pass SelectTrigger props explicitly instead of spreading them')
      } else if (ts.isIdentifier(attr.name) && attr.name.text === 'className') {
        const init = attr.initializer
        const literal = init && ts.isJsxExpression(init) ? init.expression : init
        const classes = literal && (ts.isStringLiteral(literal) || ts.isNoSubstitutionTemplateLiteral(literal))
          ? literal.text.trim().split(/\s+/).sort().join(' ') : ''
        if (!selectTriggerLayouts.has(classes)) report(attr, 'use only the static SelectTrigger layout classes w-full or w-full min-w-max')
      }
    }
  }
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && primitiveLibraries.test(node.moduleSpecifier.text)) {
      report(node, 'import behavior primitives through components/ui')
    }
    if (ts.isCallExpression(node)) {
      const first = node.arguments[0]
      if (first && ts.isStringLiteral(first)) {
        const name = node.expression.getText(tree)
        if ((name === 'import' || name === 'require') && primitiveLibraries.test(first.text)) report(node, 'import behavior primitives through components/ui')
        if (/(?:^|\.)createElement$/.test(name) && nativeFields.test(first.text)) report(node, 'use a shared primitive instead of a native form field')
      }
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName
      if (nativeFields.test(tag.getText(tree))) report(node, 'use a shared primitive instead of a native form field')
      if ((ts.isIdentifier(tag) && selectTriggerNames.has(tag.text)) ||
          (ts.isPropertyAccessExpression(tag) && tag.name.text === 'SelectTrigger')) checkSelectTrigger(node.attributes)
    }
    if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name)) {
      if (node.name.text === 'style') report(node, 'use shared CSS tokens instead of inline styles')
      if (node.name.text === 'className') checkClasses(node.initializer)
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return violations
}

export async function scan(dir, policy) {
  const problems = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = dir === '.' ? entry.name : `${dir}/${entry.name}`
    if (entry.isDirectory() && entry.name !== 'node_modules' && !(dir === '.' && ignoredDirectories.has(entry.name))) problems.push(...await scan(path, policy))
    else if (entry.isSymbolicLink()) problems.push(`${path}: symbolic links are not checked UI sources`)
    else if (entry.isFile() && sourceFile.test(path)) {
      for (const error of uiViolations(path, await readFile(path, 'utf8'), policy)) problems.push(`${path}: ${error}`)
    }
  }
  return problems
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const problems = await scan('src')
  if (problems.length) throw new Error(problems.join('\n'))
  console.log('UI source checks passed.')
}
