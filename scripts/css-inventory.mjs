import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';

const repoRoot = resolve(import.meta.dirname, '..');
const stylesRoot = resolve(repoRoot, 'src/styles');
const outputPath = resolve(repoRoot, process.env.CSS_INVENTORY_OUTPUT || 'artifacts/css-inventory.json');
const budgetPath = resolve(repoRoot, 'config/css-architecture-budget.json');
const checkBudgets = process.argv.includes('--check');

function listFiles(directory, predicate) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return listFiles(path, predicate);
    return entry.isFile() && predicate(path) ? [path] : [];
  });
}

function repoPath(path) {
  return relative(repoRoot, path).replaceAll('\\', '/');
}

function lineCount(source) {
  const trimmed = source.trimEnd();
  return trimmed ? trimmed.split(/\r?\n/).length : 0;
}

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
    parent = parent.parent;
  }
  return context.join(' > ');
}

function classesFromSelector(selector) {
  const classes = [];
  try {
    selectorParser((root) => {
      root.walkClasses((node) => classes.push(node.value));
    }).processSync(selector);
  } catch {
    // Invalid or browser-specific selectors remain represented in parseErrors.
  }
  return classes;
}

const selectorOccurrences = new Map();
const declarationBlocks = new Map();
const exactRules = new Map();
const classOccurrences = new Map();
const parseErrors = [];
let ruleCount = 0;
let declarationCount = 0;
let importantCount = 0;
let mediaRuleCount = 0;
let customPropertyDefinitions = 0;
let customPropertyUses = 0;

const files = listFiles(stylesRoot, (path) => path.endsWith('.css')).map((absolutePath) => {
  const path = repoPath(absolutePath);
  const source = readFileSync(absolutePath, 'utf8');
  let root;
  try {
    root = postcss.parse(source, { from: absolutePath });
  } catch (error) {
    parseErrors.push({ path, message: error instanceof Error ? error.message : String(error) });
    return { path, bytes: Buffer.byteLength(source), lines: lineCount(source), rules: 0, declarations: 0, important: 0 };
  }

  let fileRules = 0;
  let fileDeclarations = 0;
  let fileImportant = 0;
  root.walkAtRules('media', () => {
    mediaRuleCount += 1;
  });
  root.walkRules((rule) => {
    fileRules += 1;
    ruleCount += 1;
    const location = { path, line: rule.source?.start?.line ?? 0 };
    const selectors = rule.selectors ?? [rule.selector];
    for (const selector of selectors) {
      const normalized = selector.trim();
      const occurrences = selectorOccurrences.get(normalized) ?? [];
      occurrences.push(location);
      selectorOccurrences.set(normalized, occurrences);
      for (const className of classesFromSelector(normalized)) {
        const classLocations = classOccurrences.get(className) ?? [];
        classLocations.push(location);
        classOccurrences.set(className, classLocations);
      }
    }
    const signature = declarationSignature(rule);
    if (signature && (rule.nodes?.filter((node) => node.type === 'decl').length ?? 0) >= 2) {
      const blocks = declarationBlocks.get(signature) ?? [];
      blocks.push({ ...location, selector: rule.selector });
      declarationBlocks.set(signature, blocks);
    }
    if (signature) {
      const key = `${ruleContext(rule)}\u0000${rule.selector.trim()}\u0000${signature}`;
      const rules = exactRules.get(key) ?? [];
      rules.push({ ...location, selector: rule.selector });
      exactRules.set(key, rules);
    }
  });
  root.walkDecls((declaration) => {
    fileDeclarations += 1;
    declarationCount += 1;
    if (declaration.important) {
      fileImportant += 1;
      importantCount += 1;
    }
    if (declaration.prop.startsWith('--')) customPropertyDefinitions += 1;
    customPropertyUses += (declaration.value.match(/var\(--/g) ?? []).length;
  });

  return {
    path,
    bytes: Buffer.byteLength(source),
    lines: lineCount(source),
    rules: fileRules,
    declarations: fileDeclarations,
    important: fileImportant,
  };
});

const sourceFiles = listFiles(resolve(repoRoot, 'src'), (path) => /\.(?:ts|tsx|html)$/.test(path));
const sourceBundle = sourceFiles.map((path) => readFileSync(path, 'utf8')).join('\n');
const dynamicClassPatterns = [...sourceBundle.matchAll(/`([^`]*\$\{[^`]*)`/gs)]
  .flatMap((match) => match[1].split(/\s+/))
  .filter((token) => {
    const staticPart = token.replace(/\$\{[^}]+\}/g, '');
    return token.includes('${') && /[A-Za-z_][A-Za-z0-9_-]+/.test(staticPart);
  })
  .map((token) => {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`^${escaped.replace(/\\\$\\\{[^}]+\\\}/g, '.+?')}$`);
  });
const unusedClassCandidates = [...classOccurrences.entries()]
  .filter(([className]) => (
    !sourceBundle.includes(className) &&
    !dynamicClassPatterns.some((pattern) => pattern.test(className))
  ))
  .map(([className, locations]) => ({ className, occurrences: locations.length, locations: locations.slice(0, 6) }))
  .sort((left, right) => right.occurrences - left.occurrences || left.className.localeCompare(right.className));

const duplicateSelectors = [...selectorOccurrences.entries()]
  .filter(([, locations]) => locations.length > 1)
  .map(([selector, locations]) => ({ selector, occurrences: locations.length, locations }))
  .sort((left, right) => right.occurrences - left.occurrences || left.selector.localeCompare(right.selector));
const duplicateDeclarationBlocks = [...declarationBlocks.entries()]
  .filter(([, locations]) => locations.length > 1)
  .map(([signature, locations]) => ({ signature, occurrences: locations.length, locations }))
  .sort((left, right) => right.occurrences - left.occurrences);
const exactDuplicateRules = [...exactRules.entries()]
  .filter(([, locations]) => locations.length > 1)
  .map(([key, locations]) => ({ key, occurrences: locations.length, locations }))
  .sort((left, right) => right.occurrences - left.occurrences);

const summary = {
  files: files.length,
  lines: files.reduce((sum, file) => sum + file.lines, 0),
  bytes: files.reduce((sum, file) => sum + file.bytes, 0),
  rules: ruleCount,
  declarations: declarationCount,
  selectors: selectorOccurrences.size,
  duplicateSelectorGroups: duplicateSelectors.length,
  duplicateSelectorExtraOccurrences: duplicateSelectors.reduce((sum, item) => sum + item.occurrences - 1, 0),
  duplicateDeclarationGroups: duplicateDeclarationBlocks.length,
  duplicateDeclarationExtraOccurrences: duplicateDeclarationBlocks.reduce((sum, item) => sum + item.occurrences - 1, 0),
  exactDuplicateRuleGroups: exactDuplicateRules.length,
  exactDuplicateRuleExtraOccurrences: exactDuplicateRules.reduce((sum, item) => sum + item.occurrences - 1, 0),
  important: importantCount,
  mediaRules: mediaRuleCount,
  customPropertyDefinitions,
  customPropertyUses,
  dynamicClassPatterns: dynamicClassPatterns.length,
  unusedClassCandidates: unusedClassCandidates.length,
  parseErrors: parseErrors.length,
};

const report = {
  generatedAt: new Date().toISOString(),
  summary,
  files: files.sort((left, right) => right.lines - left.lines),
  duplicateSelectors,
  duplicateDeclarationBlocks,
  exactDuplicateRules,
  unusedClassCandidates,
  parseErrors,
};
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, JSON.stringify(report, null, 2));

const failures = [];
if (parseErrors.length) failures.push(`${parseErrors.length} stylesheet parse error(s)`);
if (checkBudgets) {
  if (!existsSync(budgetPath)) {
    failures.push('config/css-architecture-budget.json is missing');
  } else {
    const budgets = JSON.parse(readFileSync(budgetPath, 'utf8'));
    for (const [field, maximum] of Object.entries(budgets.maximums ?? {})) {
      if (typeof summary[field] === 'number' && summary[field] > maximum) {
        failures.push(`${field}=${summary[field]} exceeds ${maximum}`);
      }
    }
    for (const [path, maximum] of Object.entries(budgets.fileLineMaximums ?? {})) {
      const file = files.find((item) => item.path === path);
      if (!file) failures.push(`${path} is missing`);
      else if (file.lines > maximum) failures.push(`${path}=${file.lines} lines exceeds ${maximum}`);
    }
    for (const [prefix, maximum] of Object.entries(budgets.directoryLineMaximums ?? {})) {
      for (const file of files.filter((item) => item.path.startsWith(prefix))) {
        if (file.lines > maximum) failures.push(`${file.path}=${file.lines} lines exceeds ${maximum}`);
      }
    }
  }
}

console.log(JSON.stringify({
  ok: failures.length === 0,
  outputPath,
  summary,
  largestFiles: report.files.slice(0, 10),
  topDuplicateSelectors: duplicateSelectors.slice(0, 10).map(({ selector, occurrences }) => ({ selector, occurrences })),
  topUnusedClassCandidates: unusedClassCandidates.slice(0, 15).map(({ className, occurrences }) => ({ className, occurrences })),
}, null, 2));

if (failures.length) {
  console.error(`\nCSS architecture failures:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
