import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import postcss from 'postcss';

const repoRoot = resolve(import.meta.dirname, '..');
const entryPath = resolve(repoRoot, 'src/styles/index.css');
const writeChanges = process.argv.includes('--write');

function declarationSignature(rule) {
  const declarations = rule.nodes
    ?.filter((node) => node.type === 'decl')
    .map((declaration) => `${declaration.prop.trim().toLowerCase()}:${declaration.value.trim()}${declaration.important ? '!important' : ''}`);
  return declarations?.length ? declarations.join(';') : undefined;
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

function importedPath(importRule, fromPath) {
  const match = /^\s*(?:url\()?['"]([^'"]+\.css)['"]\)?/.exec(importRule.params);
  return match ? resolve(dirname(fromPath), match[1]) : undefined;
}

const parsedByPath = new Map();
const orderedRules = [];

function visitStylesheet(path, activeStack = new Set()) {
  if (activeStack.has(path)) throw new Error(`Circular CSS import detected at ${path}`);
  if (parsedByPath.has(path)) return;

  const source = readFileSync(path, 'utf8');
  const root = postcss.parse(source, { from: path });
  parsedByPath.set(path, { root, source });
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

const rulesByKey = new Map();
for (const item of orderedRules) {
  const signature = declarationSignature(item.rule);
  if (!signature) continue;
  const key = `${ruleContext(item.rule)}\u0000${item.rule.selector.trim()}\u0000${signature}`;
  const rules = rulesByKey.get(key) ?? [];
  rules.push(item);
  rulesByKey.set(key, rules);
}

const duplicateGroups = [...rulesByKey.values()].filter((rules) => rules.length > 1);
const removals = duplicateGroups.flatMap((rules) => rules.slice(0, -1));
const changedPaths = new Set(removals.map((item) => item.path));
if (writeChanges) {
  for (const item of removals) item.rule.remove();
  for (const path of changedPaths) {
    writeFileSync(path, parsedByPath.get(path).root.toString());
  }
}

console.log(JSON.stringify({
  ok: true,
  writeChanges,
  stylesheets: parsedByPath.size,
  duplicateGroups: duplicateGroups.length,
  removableRules: removals.length,
  changedFiles: [...changedPaths].map((path) => relative(repoRoot, path).replaceAll('\\', '/')),
}, null, 2));
