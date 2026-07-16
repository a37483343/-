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

function declarationKey(declaration) {
  return `${declaration.prop.trim().toLowerCase()}\u0000${declaration.value.trim()}\u0000${declaration.important ? 'important' : 'normal'}`;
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

const laterDeclarationsBySelector = new Map();
const removals = [];
for (let index = orderedRules.length - 1; index >= 0; index -= 1) {
  const item = orderedRules[index];
  const selectorKey = `${ruleContext(item.rule)}\u0000${item.rule.selector.trim()}`;
  const later = laterDeclarationsBySelector.get(selectorKey) ?? new Set();
  const declarations = item.rule.nodes?.filter((node) => node.type === 'decl') ?? [];
  const seenInRule = new Set();
  for (let declarationIndex = declarations.length - 1; declarationIndex >= 0; declarationIndex -= 1) {
    const declaration = declarations[declarationIndex];
    const key = declarationKey(declaration);
    if (seenInRule.has(key) || later.has(key)) removals.push({ ...item, declaration });
    seenInRule.add(key);
  }
  for (const declaration of declarations) later.add(declarationKey(declaration));
  laterDeclarationsBySelector.set(selectorKey, later);
}

const changedPaths = new Set(removals.map((item) => item.path));
let emptyRules = 0;
if (writeChanges) {
  for (const item of removals) item.declaration.remove();
  for (const item of removals) {
    if (item.rule.nodes?.every((node) => node.type !== 'decl' && node.type !== 'rule' && node.type !== 'atrule')) {
      item.rule.remove();
      emptyRules += 1;
    }
  }
  for (const path of changedPaths) writeFileSync(path, parsedByPath.get(path).toString());
}

console.log(JSON.stringify({
  ok: true,
  writeChanges,
  stylesheets: parsedByPath.size,
  redundantDeclarations: removals.length,
  emptyRulesRemoved: emptyRules,
  changedFiles: [...changedPaths].map((path) => relative(repoRoot, path).replaceAll('\\', '/')),
}, null, 2));
