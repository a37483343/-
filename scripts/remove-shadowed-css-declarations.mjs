import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import postcss from 'postcss';

const repoRoot = resolve(import.meta.dirname, '..');
const entryPath = resolve(repoRoot, 'src/styles/index.css');
const writeChanges = process.argv.includes('--write');

function importedPath(importRule, fromPath) {
  const match = /^\s*(?:url\()?['"]([^'"]+\.css)['"]\)?/.exec(importRule.params);
  return match ? resolve(dirname(fromPath), match[1]) : undefined;
}

function ruleContext(rule) {
  const context = [];
  let parent = rule.parent;
  while (parent && parent.type !== 'root') {
    if (parent.type === 'atrule') context.unshift(`@${parent.name} ${parent.params}`.trim());
    if (parent.type === 'rule') context.unshift(parent.selector.trim());
    parent = parent.parent;
  }
  return context.join(' > ');
}

const parsedByPath = new Map();
const orderedRules = [];
function visitStylesheet(path, activeStack = new Set()) {
  if (activeStack.has(path)) throw new Error(`Circular CSS import detected at ${path}`);
  if (parsedByPath.has(path)) return;
  const root = postcss.parse(readFileSync(path, 'utf8'), { from: path });
  parsedByPath.set(path, root);
  const nextStack = new Set(activeStack).add(path);
  for (const node of root.nodes) {
    if (node.type === 'atrule' && node.name.toLowerCase() === 'import') {
      const imported = importedPath(node, path);
      if (imported) visitStylesheet(imported, nextStack);
      continue;
    }
    if (node.type === 'rule' || node.type === 'atrule') {
      node.walkRules((rule) => orderedRules.push({ path, rule }));
      if (node.type === 'rule') orderedRules.push({ path, rule: node });
    }
  }
}

visitStylesheet(entryPath);

const laterPropertiesBySelector = new Map();
const removals = [];
for (let index = orderedRules.length - 1; index >= 0; index -= 1) {
  const item = orderedRules[index];
  const selectorKey = `${ruleContext(item.rule)}\u0000${item.rule.selector.trim()}`;
  const later = laterPropertiesBySelector.get(selectorKey) ?? new Map();
  const declarations = item.rule.nodes?.filter((node) => node.type === 'decl') ?? [];

  for (const declaration of declarations) {
    const property = declaration.prop.trim().toLowerCase();
    const laterImportance = later.get(property);
    const shadowed = laterImportance === 'important' || (laterImportance === 'normal' && !declaration.important);
    if (shadowed) removals.push({ ...item, declaration });
  }

  for (const declaration of declarations) {
    const property = declaration.prop.trim().toLowerCase();
    const current = later.get(property);
    if (declaration.important || !current) later.set(property, declaration.important ? 'important' : 'normal');
  }
  laterPropertiesBySelector.set(selectorKey, later);
}

const changedPaths = new Set(removals.map((item) => item.path));
let emptyRules = 0;
if (writeChanges) {
  for (const item of removals) item.declaration.remove();
  const affectedRules = new Set(removals.map((item) => item.rule));
  for (const rule of affectedRules) {
    if (rule.nodes?.every((node) => node.type !== 'decl' && node.type !== 'rule' && node.type !== 'atrule')) {
      rule.remove();
      emptyRules += 1;
    }
  }
  for (const path of changedPaths) writeFileSync(path, parsedByPath.get(path).toString());
}

console.log(JSON.stringify({
  ok: true,
  writeChanges,
  stylesheets: parsedByPath.size,
  shadowedDeclarations: removals.length,
  emptyRulesRemoved: emptyRules,
  changedFiles: [...changedPaths].map((path) => relative(repoRoot, path).replaceAll('\\', '/')),
}, null, 2));
