import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';

const repoRoot = resolve(import.meta.dirname, '..');
const entryPath = resolve(repoRoot, 'src/styles/index.css');
const inventoryPath = resolve(repoRoot, process.env.CSS_INVENTORY_OUTPUT || 'artifacts/css-inventory.json');
const writeChanges = process.argv.includes('--write');
const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
const unusedClasses = new Set(inventory.unusedClassCandidates.map((item) => item.className));

function importedPath(importRule, fromPath) {
  const match = /^\s*(?:url\()?['"]([^'"]+\.css)['"]\)?/.exec(importRule.params);
  return match ? resolve(dirname(fromPath), match[1]) : undefined;
}

function selectorRequiresUnusedClass(selector) {
  let unused = false;
  try {
    selectorParser((root) => {
      root.walkClasses((node) => {
        if (!unusedClasses.has(node.value)) return;
        let parent = node.parent;
        while (parent && parent.type !== 'root') {
          if (parent.type === 'pseudo') return;
          parent = parent.parent;
        }
        unused = true;
      });
    }).processSync(selector);
  } catch {
    return false;
  }
  return unused;
}

const parsedByPath = new Map();
function visitStylesheet(path, activeStack = new Set()) {
  if (activeStack.has(path)) throw new Error(`Circular CSS import detected at ${path}`);
  if (parsedByPath.has(path)) return;
  const root = postcss.parse(readFileSync(path, 'utf8'), { from: path });
  parsedByPath.set(path, root);
  const nextStack = new Set(activeStack).add(path);
  root.walkAtRules('import', (rule) => {
    const imported = importedPath(rule, path);
    if (imported) visitStylesheet(imported, nextStack);
  });
}

visitStylesheet(entryPath);

let removedRules = 0;
let removedSelectors = 0;
const changedPaths = new Set();
for (const [path, root] of parsedByPath) {
  root.walkRules((rule) => {
    const selectors = rule.selectors ?? [rule.selector];
    const retained = selectors.filter((selector) => !selectorRequiresUnusedClass(selector));
    if (retained.length === selectors.length) return;
    changedPaths.add(path);
    removedSelectors += selectors.length - retained.length;
    if (!retained.length) {
      rule.remove();
      removedRules += 1;
      return;
    }
    rule.selectors = retained;
  });
}

if (writeChanges) {
  for (const path of changedPaths) writeFileSync(path, parsedByPath.get(path).toString());
}

console.log(JSON.stringify({
  ok: true,
  writeChanges,
  unusedClasses: unusedClasses.size,
  removedRules,
  removedSelectors,
  changedFiles: [...changedPaths].map((path) => relative(repoRoot, path).replaceAll('\\', '/')),
}, null, 2));
