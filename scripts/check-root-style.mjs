import { readFileSync } from "node:fs";
import { ts } from "./check-ui.mjs";

const file = "src/index.tsx";
const tree = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
const explorer = tree.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "MapExplorer");
const fail = () => { throw new Error(`${file}: forward only the consumer's unchanged style to the MapExplorer root`); };
const input = explorer?.parameters[0]?.name;
if (!input || !ts.isObjectBindingPattern(input)) fail();
const prop = input.elements.find((node) => node.name.getText(tree) === "style");
if (!prop || prop.propertyName || prop.initializer || prop.dotDotDotToken) fail();

const uses = (name) => {
  const matches = [];
  function visit(node) {
    if (ts.isIdentifier(node) && node.text === name) matches.push(node);
    ts.forEachChild(node, visit);
  }
  visit(explorer);
  return matches;
};

const names = uses("rootAttributes");
const declaration = names.find((node) => ts.isVariableDeclaration(node.parent))?.parent;
const spread = names.find((node) => ts.isJsxSpreadAttribute(node.parent))?.parent;
const attrs = declaration?.initializer;
const root = spread?.parent.parent;
const result = root?.parent.parent.parent;
if (names.length !== 2 || !declaration || !(declaration.parent.flags & ts.NodeFlags.Const) ||
    declaration.parent.parent.parent !== explorer.body || !attrs || !ts.isObjectLiteralExpression(attrs) || attrs.properties.length !== 1 ||
    !ts.isShorthandPropertyAssignment(attrs.properties[0]) || attrs.properties[0].name.text !== "style" ||
    attrs.properties[0].objectAssignmentInitializer || uses("style").length !== 2 ||
    !root || !ts.isJsxOpeningElement(root) || root.tagName.getText(tree) !== "section" ||
    !result || !ts.isReturnStatement(result) || result.parent !== explorer.body ||
    root.attributes.properties.filter(ts.isJsxSpreadAttribute).length !== 1) fail();
