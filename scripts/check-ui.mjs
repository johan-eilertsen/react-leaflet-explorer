import { readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classDiagnostics, colorViolation, cssDiagnostics, staticClassMessage } from './ui-style.mjs'
import { includesVisibleLabel, isClickHere, normalizeText, textAdvice } from './ui-text.mjs'

export const ts = createRequire(new URL('./assembly-check/package.json', import.meta.url))('typescript')
if (ts.version !== '6.0.3') throw new Error('Install the isolated parser: npm ci --prefix scripts/assembly-check --strict-peer-deps')

const catalogPrimitives = new Set([
  'alert', 'alert-dialog', 'badge', 'button', 'card', 'combobox', 'csp-provider', 'dialog',
  'choice-fields', 'filter-combobox', 'input', 'label', 'menu', 'popover', 'select', 'sheet', 'skeleton', 'slider', 'table-controls', 'tabs', 'textarea',
].map((name) => `src/components/ui/${name}.tsx`))
const ignoredDirectories = new Set(['.assembly', '.git', '.next', '.registry-build', '.turbo', '.vite', 'coverage', 'dist', 'node_modules', 'out', 'playwright-report', 'test-results'])
export const sourceFile = /\.(?:[cm]?[jt]s|[jt]sx|css)$/
const nativeFields = /^(input|select|textarea|option|optgroup|datalist)$/
const nativeControls = /^(button|dialog|progress)$/
const primitiveLibraries = /^(@base-ui\/react(?:\/|$)|@radix-ui\/|radix-ui(?:\/|$)|cmdk(?:\/|$))/
const selectTriggerLayouts = new Set(['w-full', 'min-w-max w-full'])
const primitiveFamilies = /^(?:Accordion(?:Item|Trigger|Content)?|Alert(?:Description|Title)?|AlertDialog(?:Trigger|Content|Title|Description|Action|Cancel|Header|Footer)?|Avatar(?:Image|Fallback)?|Badge|Button|Calendar|Card(?:Header|Title|Description|Content|Footer|Inset|Action)?|Checkbox|Collapsible(?:Trigger|Content)?|Combobox(?:Input|InputGroup|Trigger|Clear|Content|Item|Empty|List|ItemIndicator)?|Command(?:Dialog|Input|List|Empty|Group|Item|Separator)?|Dialog(?:Trigger|Close|Content|Title|Description|Header|Footer|Overlay|Portal)?|Drawer(?:Trigger|Content|Close|Title|Description)?|DropdownMenu(?:Trigger|Content|Item|CheckboxItem|RadioItem|Separator|Label|Group|Sub|SubTrigger|SubContent)?|HoverCard(?:Trigger|Content)?|Input(?:Group|OTP)?|Label|Menu(?:Trigger|Content|Item|CheckboxItem|RadioItem|Group|Label|Separator)?|NavigationMenu|Popover(?:Trigger|Content|Anchor|Close)?|Progress|RadioGroup(?:Item)?|Select(?:Trigger|Value|Content|Item|Group|Label|Separator|ScrollUpButton|ScrollDownButton)?|Separator|Sheet(?:Trigger|Close|Content|Header|Title|Description|Footer)?|Skeleton|Slider|Switch|Tabs(?:List|Trigger|Content)?|Textarea|Toggle(?:Group|GroupItem)?|Tooltip(?:Trigger|Content|Provider)?)$/
const controlRoles = /^(?:button|link|dialog|alertdialog|checkbox|combobox|listbox|option|menu|menubar|menuitem(?:checkbox|radio)?|radiogroup|radio|slider|spinbutton|switch|tab|tablist|tabpanel|tooltip|progressbar|textbox)$/
const buttonTags = /^(?:button|Button|SortButton|Combobox(?:Trigger|Clear)|(?:Dialog|AlertDialog|Sheet|Popover)(?:Trigger|Close|Action|Cancel)|(?:Menu|DropdownMenu)Trigger|TabsTrigger|Toggle(?:GroupItem)?)$/
const classBuilders = /^(?:cn|clsx|twMerge|cva|buttonVariants|badgeVariants|alertVariants|partClasses)$/
const paintAttributes = /^(?:fill|stroke|color|stopColor|stop-color|floodColor|flood-color|lightingColor|lighting-color|bgcolor)$/i
const naturalButtonChildren = /^(?:span|strong|b|em|i|small|s|u|abbr|code|mark|time|kbd)$/
const monitorText = /^(?:p|h[1-6]|label|legend|summary|figcaption|caption|Alert|AlertDescription|DialogDescription|SheetDescription|AlertDialogDescription|ComboboxEmpty)$/
const textProps = /^(?:aria-label|label|emptyText|triggerLabel|clearLabel|placeholder)$/
const decodeEntity = (value) => value.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (original, decimal, hex, named) => {
  const code = decimal ? Number(decimal) : hex ? Number.parseInt(hex, 16) : undefined
  return code !== undefined && code <= 0x10ffff ? String.fromCodePoint(code) : ({ nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[named] ?? original
})

function initializer(attr) {
  if (!attr?.initializer) return undefined
  return ts.isJsxExpression(attr.initializer) ? attr.initializer.expression : attr.initializer
}

function unwrap(node) {
  while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node))) node = node.expression
  return node
}

function sourceDiagnostics(path, text, approved, uiDir, authoring) {
  const problems = []
  const advice = []
  const relative = path.startsWith(`${uiDir}/`)
  if (relative && !approved) problems.push('1: unapproved UI primitive; look up the configured shadcn component first')
  const tree = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)
  let checker
  if (text.includes('next/font/google')) {
    const options = { noLib: true, noResolve: true, allowJs: true, jsx: ts.JsxEmit.Preserve }
    const host = ts.createCompilerHost(options)
    host.getSourceFile = (name) => name === path ? tree : undefined
    host.fileExists = (name) => name === path
    host.readFile = (name) => name === path ? text : undefined
    checker = ts.createProgram([path], options, host).getTypeChecker()
  }
  const nextFontVariable = (node) => {
    if (!checker || !ts.isPropertyAccessExpression(node) || node.name.text !== 'variable' || !ts.isIdentifier(node.expression)) return false
    const declarations = checker.getSymbolAtLocation(node.expression)?.declarations
    if (declarations?.length !== 1) return false
    const declaration = declarations[0]
    if (!ts.isVariableDeclaration(declaration) || !ts.isIdentifier(declaration.name) ||
      !ts.isVariableDeclarationList(declaration.parent) || !(declaration.parent.flags & ts.NodeFlags.Const) ||
      !ts.isVariableStatement(declaration.parent.parent) || declaration.parent.parent.parent !== tree) return false
    const symbol = checker.getSymbolAtLocation(node.expression)
    let mutable = false
    const inspect = (part) => {
      if (ts.isIdentifier(part) && part !== declaration.name && checker.getSymbolAtLocation(part) === symbol) {
        const access = part.parent
        const use = access.parent
        if (!ts.isPropertyAccessExpression(access) || access.expression !== part || access.name.text !== 'variable' ||
          ts.isDeleteExpression(use) || (ts.isBinaryExpression(use) && use.left === access &&
          use.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && use.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
          ((ts.isPrefixUnaryExpression(use) || ts.isPostfixUnaryExpression(use)) &&
          (use.operator === ts.SyntaxKind.PlusPlusToken || use.operator === ts.SyntaxKind.MinusMinusToken))) mutable = true
      }
      ts.forEachChild(part, inspect)
    }
    inspect(tree)
    if (mutable) return false
    const call = declaration.initializer
    if (!call || !ts.isCallExpression(call) || !ts.isIdentifier(call.expression) || call.questionDotToken) return false
    const imported = checker.getSymbolAtLocation(call.expression)?.declarations
    if (imported?.length !== 1 || !ts.isImportSpecifier(imported[0]) || imported[0].isTypeOnly) return false
    const clause = imported[0].parent.parent
    const statement = clause.parent
    return ts.isImportClause(clause) && !clause.isTypeOnly && ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === 'next/font/google'
  }
  const bindings = new Map()
  const imports = new Map()
  const cssModules = new Set()
  const forwardedClasses = new Map()
  const checked = new Set()
  const firstPart = (name) => name.split('.').at(-1)
  const walk = (node, visitor) => { visitor(node); ts.forEachChild(node, (child) => walk(child, visitor)) }
  const collect = (name, value) => bindings.set(name, bindings.has(name) ? null : value)
  const finding = (node, message, results = problems) => {
    const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree))
    const finding = `${line + 1}: ${message}`
    if (!results.includes(finding)) results.push(finding)
  }
  walk(tree, (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const isConstant = ts.isVariableDeclarationList(node.parent) && Boolean(node.parent.flags & ts.NodeFlags.Const)
      collect(node.name.text, isConstant ? node.initializer : null)
    }
    if (ts.isParameter(node) || ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isClassDeclaration(node)) {
      if (node.name && ts.isIdentifier(node.name)) collect(node.name.text, null)
    }
    if (ts.isBindingElement(node) && ts.isIdentifier(node.name)) {
      collect(node.name.text, null)
      if (!node.initializer && (node.propertyName ?? node.name).getText(tree) === 'className' && ts.isParameter(node.parent.parent)) {
        const owner = node.parent.parent.parent
        forwardedClasses.set(owner, new Set([...(forwardedClasses.get(owner) ?? []), node.name.text]))
      }
    }
    if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) return
    const clause = node.importClause
    const named = clause?.namedBindings
    if (clause?.name && /\.module\.css$/.test(node.moduleSpecifier.text)) cssModules.add(clause.name.text)
    if (named && ts.isNamedImports(named)) for (const entry of named.elements) {
      imports.set(entry.name.text, (entry.propertyName ?? entry.name).text)
    }
  })
  const tagName = (node) => {
    const full = node.tagName.getText(tree)
    return imports.get(full) ?? firstPart(full)
  }
  const namedAttr = (node, name) => node.attributes.properties.find((attr) => ts.isJsxAttribute(attr) && attr.name.getText(tree) === name)
  const valueOf = (node, seen = new Set()) => {
    node = unwrap(node)
    if (!node || seen.has(node)) return
    seen.add(node)
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return decodeEntity(node.text)
    if (ts.isIdentifier(node)) return valueOf(bindings.get(node.text), seen)
    if (ts.isNumericLiteral(node)) return node.text
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = valueOf(node.left, new Set(seen)); const right = valueOf(node.right, new Set(seen))
      if (left !== undefined && right !== undefined) return left + right
    }
    if (ts.isTemplateExpression(node)) {
      let result = node.head.text
      for (const part of node.templateSpans) {
        const value = valueOf(part.expression, new Set(seen))
        if (value === undefined) return
        result += value + part.literal.text
      }
      return result
    }
  }
  const isForwardedClass = (node) => {
    for (let owner = node.parent; owner; owner = owner.parent) {
      if (ts.isFunctionLike(owner) && forwardedClasses.get(owner)?.has(node.text)) return true
    }
    return false
  }
  const visitClasses = (candidate, mode = 'classes', seen = new Set()) => {
    const node = unwrap(candidate)
    if (!node || seen.has(node)) return Boolean(!node)
    const next = new Set(seen).add(node)
    if (nextFontVariable(node)) return true
    const constant = valueOf(node)
    if (constant !== undefined) {
      for (const message of classDiagnostics(constant)) finding(node, message)
      return true
    }
    const check = (child, childMode = mode) => visitClasses(child, childMode, next)
    if (ts.isTemplateExpression(node)) {
      const literals = [node.head.text, ...node.templateSpans.map((part) => part.literal.text)]
      if (node.templateSpans.some((part, index) =>
        !nextFontVariable(unwrap(part.expression)) ||
        ((index > 0 || literals[index]) && !/\s$/.test(literals[index])) ||
        ((index < node.templateSpans.length - 1 || literals[index + 1]) && !/^\s/.test(literals[index + 1])))) return false
      for (const literal of literals) for (const message of classDiagnostics(literal)) finding(node, message)
      return true
    }
    if (ts.isIdentifier(node)) {
      if (/^(?:undefined|null|false|true)$/.test(node.text)) return true
      return isForwardedClass(node) || approved && /^(?:className|positionerClassName|extra)$/.test(node.text) || bindings.has(node.text) && Boolean(bindings.get(node.text)) && check(bindings.get(node.text))
    }
    if (node.kind === ts.SyntaxKind.NullKeyword || node.kind === ts.SyntaxKind.FalseKeyword || node.kind === ts.SyntaxKind.TrueKeyword) return true
    if (ts.isConditionalExpression(node)) return [check(node.whenTrue), check(node.whenFalse)].every(Boolean)
    if (ts.isBinaryExpression(node)) {
      if (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return check(node.right)
      if ([ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)) return [check(node.left), check(node.right)].every(Boolean)
    }
    if (ts.isArrayLiteralExpression(node)) return node.elements.map((element) => check(element)).every(Boolean)
    if (ts.isObjectLiteralExpression(node)) return node.properties.map((property) => {
      if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) return false
      if (mode === 'config') {
        const key = property.name.getText(tree).replace(/^["']|["']$/g, '')
        if (key === 'variants') return check(property.initializer, 'variants')
        if (key === 'compoundVariants') return check(property.initializer, 'compound')
        return key === 'defaultVariants'
      }
      if (mode === 'compound') return !/^(?:class|className)$/.test(property.name.getText(tree).replace(/^["']|["']$/g, '')) || check(property.initializer)
      if (mode === 'variants') return check(property.initializer, 'choices')
      if (mode === 'choices') return check(property.initializer)
      if (ts.isComputedPropertyName(property.name)) return check(property.name.expression)
      const key = property.name.text
      if (key === undefined) return false
      for (const message of classDiagnostics(key)) finding(property.name, message)
      return true
    }).every(Boolean)
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
      if (cssModules.has(node.expression.text)) return true
      const object = unwrap(bindings.get(node.expression.text))
      if (object && ts.isObjectLiteralExpression(object)) return object.properties.some((property) => ts.isPropertyAssignment(property) && property.name.getText(tree).replace(/^["']|["']$/g, '') === node.name.text && check(property.initializer))
    }
    if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) return check(node.body)
    if ((approved) && ts.isPropertyAccessExpression(node) && node.name.text === 'className') return true
    if (ts.isCallExpression(node)) {
      const fn = node.expression.getText(tree)
      const callee = imports.get(fn) ?? fn
      if (callee === 'cva') return [check(node.arguments[0]), check(node.arguments[1], 'config')].every(Boolean)
      if (callee.endsWith('Variants') && classBuilders.test(callee)) return node.arguments.every((arg) => {
        if (!ts.isObjectLiteralExpression(arg)) return false
        return arg.properties.map((prop) => !prop.name || prop.name.getText(tree) !== 'className' || check(prop.initializer ?? prop.name)).every(Boolean)
      })
      if (classBuilders.test(callee)) return node.arguments.map((arg) => check(arg)).every(Boolean)
      if ((approved) && /^className$|^positionerClassName$|^extra$/.test(fn)) return true
    }
    return false
  }
  const checkClasses = (node) => {
    if (!node || checked.has(node)) return
    checked.add(node)
    if (!visitClasses(node)) {
      const expression = unwrap(node)
      const fragment = ts.isTemplateExpression(expression) ? expression.head.text
        : ts.isBinaryExpression(expression) && expression.operatorToken.kind === ts.SyntaxKind.PlusToken ? valueOf(expression.left) : undefined
      finding(node, staticClassMessage(fragment))
    }
  }
  const visuallyHidden = (node) => /(?:^|\s)sr-only(?:\s|$)/.test(valueOf(initializer(namedAttr(node, 'className'))) ?? '')
  const isHidden = (node) => valueOf(initializer(namedAttr(node, 'aria-hidden'))) === 'true' ||
    initializer(namedAttr(node, 'aria-hidden'))?.kind === ts.SyntaxKind.TrueKeyword || Boolean(namedAttr(node, 'hidden'))
  const textParts = (children, action, includeScreenReader = false) => children.map((child) => {
    if (ts.isJsxText(child)) return decodeEntity(child.getText(tree)).replace(/\r?\n\s*/g, ' ')
    if (ts.isJsxExpression(child)) {
      if (!child.expression) return ''
      const value = valueOf(child.expression)
      return action && /[\n\r]/.test(value ?? '') ? '\n' : value
    }
    if (ts.isJsxFragment(child)) return textParts(child.children, action, includeScreenReader)
    const tag = ts.isJsxElement(child) ? child.openingElement : child
    if (!ts.isJsxOpeningElement(tag) && !ts.isJsxSelfClosingElement(tag)) return
    const name = tagName(tag)
    if (name === 'br') return action ? '\n' : ' '
    if (isHidden(tag) || !includeScreenReader && visuallyHidden(tag) || /^(?:svg|Icon[A-Z])/.test(name)) return ''
    if (ts.isJsxElement(child) && naturalButtonChildren.test(name)) return textParts(child.children, action, includeScreenReader)
    return undefined
  }).reduce((combined, part) => combined === undefined || part === undefined ? undefined : combined + part, '')
  const hasExplicitBreak = (members) => members.some((node) => {
    if (ts.isJsxElement(node)) return !isHidden(node.openingElement) && !visuallyHidden(node.openingElement) && hasExplicitBreak(node.children)
    if (ts.isJsxFragment(node)) return hasExplicitBreak(node.children)
    if (ts.isJsxSelfClosingElement(node)) return tagName(node) === 'br' && !isHidden(node) && !visuallyHidden(node)
    if (ts.isJsxExpression(node) && node.expression) return hasExplicitBreak([node.expression])
    if (ts.isConditionalExpression(node)) return hasExplicitBreak([node.whenTrue, node.whenFalse])
    if (ts.isParenthesizedExpression(node)) return hasExplicitBreak([node.expression])
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return hasExplicitBreak([node.right])
    return /[\n\r]/.test(valueOf(node) ?? '')
  })
  const insideRender = (node) => {
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (ts.isJsxAttribute(parent)) return parent.name.getText(tree) === 'render'
      if (ts.isJsxElement(parent) || ts.isJsxFragment(parent)) return false
    }
    return false
  }
  const checkCopy = (node, name, members, role) => {
    const action = buttonTags.test(name) || role === 'button'
    const link = name === 'a' || name === 'Link'
    const label = namedAttr(node, 'aria-label')
    const referenced = namedAttr(node, 'aria-labelledby')
    const explicitName = valueOf(initializer(label))
    const visible = name === 'SortButton' ? valueOf(initializer(namedAttr(node, 'label'))) : textParts(members, action)
    const svgName = members.some((child) => ts.isJsxElement(child) && tagName(child.openingElement) === 'svg' && !isHidden(child.openingElement) &&
      (child.children.some((n) => ts.isJsxElement(n) && tagName(n.openingElement) === 'title' && normalizeText(textParts(n.children, false) ?? '')) || namedAttr(child.openingElement, 'aria-label')))
    if (action && !insideRender(node)) {
      if (explicitName !== undefined && !normalizeText(explicitName) || referenced && valueOf(initializer(referenced)) === '') finding(label ?? referenced, 'give the button a nonempty accessible name')
      else if (visible !== undefined && !normalizeText(visible) && !label && !referenced && !namedAttr(node, 'title') && !svgName &&
        !normalizeText(textParts(members, false, true) ?? '') && !namedAttr(node, 'children') && !namedAttr(node, 'render') && !node.attributes.properties.some(ts.isJsxSpreadAttribute)) finding(node, 'give the button visible text or a localized accessible name for its icon')
      if (hasExplicitBreak(members) || visible?.includes('\n')) finding(node, 'keep visible button text on one line; remove the explicit line break')
      if (visible && /[\p{L}\p{N}]/u.test(visible) && explicitName && !referenced && !includesVisibleLabel(explicitName, visible)) finding(label, 'include the visible button text in its accessible name')
    }
    if (action || link) {
      if ([visible, explicitName].some((value) => value !== undefined && isClickHere(value))) finding(node, 'replace “Click here” / “Klikk her” with the actual action or destination')
    }
    const warn = (at, value, isAction = action || link) => {
      const message = value === undefined ? undefined : textAdvice(value, isAction)
      if (message) finding(at, `advice: ${message}`, advice)
    }
    if (action || link || monitorText.test(name) || role === 'alert' || role === 'status') warn(node, visible)
    for (const attr of node.attributes.properties) {
      if (ts.isJsxAttribute(attr) && textProps.test(attr.name.getText(tree))) warn(attr, valueOf(initializer(attr)))
    }
  }
  walk(tree, (node) => {
    if (!approved && (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && primitiveLibraries.test(node.moduleSpecifier.text)) finding(node, 'import behavior primitives through components/ui')
    if (!approved && ((ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isClassDeclaration(node)) && node.name || ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && !ts.isIdentifier(unwrap(node.initializer))) && primitiveFamilies.test(node.name.text)) {
      finding(node, `do not define a parallel ${node.name.text}; look up the configured shadcn component and compose it`)
    }
    if (ts.isCallExpression(node)) {
      const fn = node.expression.getText(tree)
      const name = imports.get(fn) ?? fn
      const first = valueOf(node.arguments[0])
      if (first && !approved) {
        if ((fn === 'import' || fn === 'require') && primitiveLibraries.test(first)) finding(node, 'import behavior primitives through components/ui')
        if (/(?:^|\.)(?:createElement|jsx|jsxs|jsxDEV)$/.test(name)) {
          if (nativeFields.test(first)) finding(node, 'use a shared primitive instead of a native form field')
          if (nativeControls.test(first)) finding(node, `use a shared primitive instead of a native ${first}`)
        }
      }
      if (name === 'cva') checkClasses(node)
    }
    if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) return
    const tag = tagName(node)
    const native = /^[a-z]/.test(tag) && !node.tagName.getText(tree).includes('.')
    const role = valueOf(initializer(namedAttr(node, 'role')))
    if (!approved && ['filter-dialog', 'table-filter-dialog'].includes(valueOf(initializer(namedAttr(node, 'data-slot'))))) {
      finding(node, 'keep all criteria inside the table combobox')
    }
    if (tag === 'table' && valueOf(initializer(namedAttr(node, 'data-filterable'))) === 'true') {
      finding(node, 'use DataTable or mark the container holding both the filter and table')
    }
    if (!approved && native) {
      if (nativeFields.test(tag)) finding(node, 'use a shared primitive instead of a native form field')
      if (nativeControls.test(tag)) finding(node, `use a shared primitive instead of a native ${tag}`)
      if (role?.split(/\s+/).some((part) => controlRoles.test(part)) && !(tag === 'a' && role === 'link' && namedAttr(node, 'href'))) finding(node, `use a shared primitive instead of a native role="${role}" control`)
      const genuineLink = tag === 'a' && Boolean(namedAttr(node, 'href'))
      if (!genuineLink && /^(?:div|span|p|li|a|section|article|img|svg|path)$/i.test(tag) && ['onClick', 'onKeyDown', 'onKeyUp', 'onKeyPress'].some((attr) => namedAttr(node, attr))) finding(node, 'use a shared control or a real link instead of a clickable non-control element')
    }
    const selectTrigger = tag === 'SelectTrigger' && !approved
    if (selectTrigger) {
      for (const attr of node.attributes.properties) {
        if (ts.isJsxSpreadAttribute(attr)) finding(attr, 'pass SelectTrigger props explicitly instead of spreading them')
        else if (attr.name.getText(tree) === 'className') {
          const init = initializer(attr)
          const value = init && (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init)) ? init.text.trim().split(/\s+/).sort().join(' ') : ''
          if (!selectTriggerLayouts.has(value)) finding(attr, 'SelectTrigger only accepts static layout classes to keep shared sizing. Omit className or use `w-full` or `w-full min-w-max` here; put other layout on a wrapper. Re-run your build.')
        }
      }
    }
    for (const attr of node.attributes.properties) {
      if (!ts.isJsxAttribute(attr)) continue
      const name = attr.name.getText(tree)
      if (name === 'style') finding(attr, 'use shared CSS tokens instead of inline styles')
      if (name === 'className' && !selectTrigger) checkClasses(initializer(attr))
      if (paintAttributes.test(name)) {
        const init = initializer(attr)
        const value = valueOf(init)
        if (value !== undefined && !(name === 'stroke' && init && ts.isNumericLiteral(init) && !native) && colorViolation(value)) finding(attr, 'use a semantic color token instead of a local color attribute')
      }
    }
    const children = ts.isJsxOpeningElement(node) && ts.isJsxElement(node.parent) ? node.parent.children : []
    if (!approved || authoring) checkCopy(node, tag, children, role)
  })
  return { problems, advice }
}

export function uiDiagnostics(path, text, { approved = catalogPrimitives, uiDir = 'src/components/ui', authoring = true } = {}) {
  if (path.endsWith('.css')) return { problems: cssDiagnostics(text), advice: [] }
  return sourceDiagnostics(path, text, approved.has(path), uiDir, authoring && approved.has(path))
}

export function uiViolations(path, text, policy) {
  return uiDiagnostics(path, text, policy).problems
}

export async function scan(dir, policy, collectSource, collectStyle) {
  const problems = []
  const advice = []
  const visit = async (folder) => {
    const entries = (await readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const path = folder === '.' ? entry.name : `${folder}/${entry.name}`
      if (entry.isDirectory() && entry.name !== 'node_modules' && !(resolve(folder) === resolve('.') && ignoredDirectories.has(entry.name))) await visit(path)
      else if (entry.isSymbolicLink()) problems.push(`${path}: symbolic links are not checked UI sources`)
      else if (entry.isFile() && sourceFile.test(path)) {
        const bytes = await readFile(path)
        if (/(?:^|\/)vendor\/shadcn-4\.(?:22|24)\.1\.css$/.test(path)) {
          const digest = createHash('sha256').update(bytes).digest('hex')
          if (digest !== '4c371f7a1ff5d219ae2f7ff28bd256b4346fd546fe46fbae22092e57db2f0fae') problems.push(`${path}: shadcn CSS source drift`)
          continue
        }
        const text = bytes.toString('utf8')
        const result = uiDiagnostics(path, text, policy)
        problems.push(...result.problems.map((message) => `${path}:${message}`))
        advice.push(...result.advice.map((message) => `${path}:${message}`))
        if (path.endsWith('.css')) collectStyle?.(path, text)
        else if (!policy?.approved?.has(path)) collectSource?.(path, text)
      }
    }
  }
  await visit(dir)
  return { problems, advice }
}

export function enforce({ problems, advice }) {
  for (const message of advice) console.warn(message)
  if (problems.length) {
    for (const message of problems) console.error(message)
    process.exitCode = 1
    return false
  }
  return true
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  if (enforce(await scan('src'))) console.log('UI source checks passed.')
}
