import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

function getSection(text, startRegex, endRegex) {
  const startMatch = text.match(startRegex);
  assert.ok(startMatch, `Missing section matching ${startRegex}`);
  const rest = text.slice(startMatch.index + startMatch[0].length);
  if (!endRegex) return rest;
  const endMatch = rest.match(endRegex);
  return endMatch ? rest.slice(0, endMatch.index) : rest;
}

function extractDeployPushPaths(deployText) {
  const pushBlock = getSection(deployText, /^on:\n[\s\S]*?^  push:\n/m, /^  workflow_dispatch:|^\S/m);
  const pathsBlock = getSection(pushBlock, /^    paths:\n/m, /^    \S|^  \S/m);
  return [...pathsBlock.matchAll(/^      - ['"]?([^'"\n]+)['"]?$/gm)].map((m) => m[1].trim());
}

function extractUploadArtifactPaths(integrityText) {
  const stepBlock = getSection(
    integrityText,
    /uses:\s*actions\/upload-artifact@v4\n/m,
    /^\s*-\s+(?:name|uses|run):|\n\S/m
  );
  const pathBlockMatch = stepBlock.match(/path:\s*\|\n((?:\s+[^\n]+\n?)+)/);
  assert.ok(pathBlockMatch, 'upload-artifact must declare multi-line path list');
  const lines = pathBlockMatch[1].split('\n');
  const firstIndent = lines[0].match(/^(\s+)/)?.[1]?.length ?? 0;
  const out = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const indent = line.match(/^(\s+)/)?.[1]?.length ?? 0;
    if (indent < firstIndent) break;
    out.push(line.trim());
  }
  return { stepBlock, paths: out };
}

function stripJsonComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

test('document-integrity.yml enforces minimal permissions, PR concurrency, timeout, and required checks without paths-ignore', () => {
  const yml = readRepoFile('.github/workflows/document-integrity.yml');
  const topPermissions = getSection(yml, /^permissions:\n/m, /^\S/m);
  assert.match(topPermissions, /^\s+contents:\s*read\s*$/m);
  assert.doesNotMatch(topPermissions, /write/);
  assert.doesNotMatch(yml, /\bpaths-ignore:/);
  assert.match(
    yml,
    /^concurrency:\n[\s\S]*?cancel-in-progress:\s*\$\{\{\s*github\.event_name == 'pull_request'\s*\}\}/m
  );
  assert.match(yml, /^\s+timeout-minutes:\s*(?:1[0-5]|[1-9])\s*$/m);
  assert.doesNotMatch(yml, /^\s+persist-credentials:\s*false\s*$/m);
  assert.match(yml, /git config --local --unset-all 'http\.https:\/\/github\.com\/\.extraheader'/);
  assert.match(yml, /npm run test:traceability/);
  assert.match(yml, /npm run docs:check:strict/);
  assert.match(yml, /node --test tests\/ci-workflow-contract\.test\.mjs/);
});

test('document-integrity.yml uploads only generated trace report JSONs with bounded retention-days', () => {
  const yml = readRepoFile('.github/workflows/document-integrity.yml');
  const { stepBlock, paths } = extractUploadArtifactPaths(yml);
  assert.deepEqual(paths, [
    'docs/traceability/reports/latest.json',
    'docs/traceability/reports/checker-tests.json',
  ]);
  for (const p of paths) {
    assert.ok(!p.endsWith('/'), `Artifact path must not upload an entire directory: ${p}`);
  }
  const retentionMatch = stepBlock.match(/retention-days:\s*(\d+)/);
  assert.ok(retentionMatch, 'upload-artifact must set retention-days');
  const days = Number(retentionMatch[1]);
  assert.ok(days >= 1 && days <= 30, `retention-days must be 1..30, got ${days}`);
});

test('document-integrity.yml uploaded report paths match scripts/traceability.py and scripts/test_traceability.py', () => {
  const yml = readRepoFile('.github/workflows/document-integrity.yml');
  const { paths } = extractUploadArtifactPaths(yml);
  const traceabilityPy = readRepoFile('scripts/traceability.py');
  const testTraceabilityPy = readRepoFile('scripts/test_traceability.py');

  const defaultReportMatch = traceabilityPy.match(/--report['"]\s*,\s*default=['"]([^'"]+)['"]/);
  assert.ok(defaultReportMatch, 'scripts/traceability.py must define default --report path');
  assert.ok(
    paths.includes(defaultReportMatch[1]),
    `Missing traceability.py default report in artifact paths: ${defaultReportMatch[1]}`
  );

  assert.match(
    testTraceabilityPy,
    /['"]docs\/traceability\/reports['"]\){1,2}\s*\/\s*['"]checker-tests\.json['"]/
  );
  assert.ok(paths.includes('docs/traceability/reports/checker-tests.json'));
});

test('deploy.yml isolates pages/id-token write permissions and configure-pages@v5 to deploy job only', () => {
  const yml = readRepoFile('.github/workflows/deploy.yml');
  const topPermissions = getSection(yml, /^permissions:\n/m, /^\S/m);
  assert.match(topPermissions, /^\s+contents:\s*read\s*$/m);
  assert.doesNotMatch(topPermissions, /pages:\s*write/);
  assert.doesNotMatch(topPermissions, /id-token:\s*write/);

  const buildJob = getSection(yml, /^  build:\n/m, /^  deploy:\n/m);
  const deployJob = getSection(yml, /^  deploy:\n/m, null);

  assert.doesNotMatch(buildJob, /pages:\s*write/);
  assert.doesNotMatch(buildJob, /id-token:\s*write/);
  assert.doesNotMatch(buildJob, /actions\/configure-pages@/);
  assert.match(buildJob, /uses:\s*actions\/upload-pages-artifact@v3/);

  assert.match(deployJob, /needs:\s*build/);
  assert.match(deployJob, /pages:\s*write/);
  assert.match(deployJob, /id-token:\s*write/);
  assert.match(deployJob, /uses:\s*actions\/configure-pages@v5/);
  assert.match(deployJob, /uses:\s*actions\/deploy-pages@v4/);
});

test('deploy.yml preserves pages concurrency, workflow_dispatch, timeouts, and git auth header cleanup', () => {
  const yml = readRepoFile('.github/workflows/deploy.yml');
  assert.match(yml, /^  workflow_dispatch:\s*$/m);
  assert.match(
    yml,
    /^concurrency:\n[\s\S]*?group:\s*["']pages["'][\s\S]*?cancel-in-progress:\s*false/m
  );

  const buildJob = getSection(yml, /^  build:\n/m, /^  deploy:\n/m);
  const deployJob = getSection(yml, /^  deploy:\n/m, null);
  assert.match(buildJob, /^\s+timeout-minutes:\s*(?:1[0-5]|[1-9])\s*$/m);
  assert.match(deployJob, /^\s+timeout-minutes:\s*(?:1[0-5]|[1-9])\s*$/m);
  assert.doesNotMatch(buildJob, /^\s+persist-credentials:\s*false\s*$/m);
  assert.match(buildJob, /git config --local --unset-all 'http\.https:\/\/github\.com\/\.extraheader'/);
});

test('deploy.yml push.paths covers all frontend build inputs and excludes non-app files', () => {
  const yml = readRepoFile('.github/workflows/deploy.yml');
  const pushPaths = extractDeployPushPaths(yml);
  const requiredPaths = [
    'index.html',
    'src/**',
    'public/**',
    'package.json',
    'package-lock.json',
    'vite.config.ts',
    'tsconfig.json',
    'tsconfig.app.json',
    'tsconfig.node.json',
    'tailwind.config.js',
    'postcss.config.js',
    '.github/workflows/deploy.yml',
  ];
  for (const req of requiredPaths) {
    assert.ok(pushPaths.includes(req), `deploy.yml push.paths missing ${req}`);
    if (!req.includes('*')) {
      assert.ok(fs.existsSync(path.join(ROOT, req)), `Referenced build input does not exist: ${req}`);
    }
  }
  for (const excluded of ['tests/**', 'docs/**', 'outputs/**', 'deliverables/**', '.gitattributes']) {
    assert.ok(!pushPaths.includes(excluded), `deploy.yml push.paths must not include non-app path: ${excluded}`);
  }
});

test('deploy.yml push.paths stays aligned with tsconfig includes and tailwind content globs', () => {
  const yml = readRepoFile('.github/workflows/deploy.yml');
  const pushPaths = new Set(extractDeployPushPaths(yml));

  const tsconfigApp = JSON.parse(stripJsonComments(readRepoFile('tsconfig.app.json')));
  for (const entry of tsconfigApp.include ?? []) {
    const expected = entry.includes('.') ? entry : `${entry.replace(/\/+$/, '')}/**`;
    assert.ok(
      pushPaths.has(expected),
      `tsconfig.app.json include "${entry}" must be covered by deploy.yml push.paths (${expected})`
    );
  }

  const tsconfigNode = JSON.parse(stripJsonComments(readRepoFile('tsconfig.node.json')));
  for (const entry of tsconfigNode.include ?? []) {
    assert.ok(
      pushPaths.has(entry),
      `tsconfig.node.json include "${entry}" must be covered by deploy.yml push.paths`
    );
  }

  const tailwind = readRepoFile('tailwind.config.js');
  const contentMatches = [...tailwind.matchAll(/["']\.\/([^"']+)["']/g)].map((m) => m[1]);
  assert.ok(contentMatches.length >= 2, 'tailwind.config.js content globs must be readable');
  for (const glob of contentMatches) {
    const rootSegment = glob.split('/')[0];
    const covered = pushPaths.has(glob) || pushPaths.has(`${rootSegment}/**`);
    assert.ok(
      covered,
      `tailwind.config.js content glob "${glob}" must be covered by deploy.yml push.paths`
    );
  }
});
