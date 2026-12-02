// Brand Centralisation Checker Script (R0-9)
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const brandPath = path.join(rootDir, 'brand.js');

if (!fs.existsSync(brandPath)) {
  console.error('[check-brand] brand.js not found!');
  process.exit(1);
}

// Extract BRAND object from brand.js
const brandCode = fs.readFileSync(brandPath, 'utf8');
const match = brandCode.match(/const BRAND = ({[\s\S]*?});/);
if (!match) {
  console.error('[check-brand] Could not parse BRAND from brand.js');
  process.exit(1);
}
const BRAND = eval('(' + match[1] + ')');

console.log('[check-brand] Scanning repository for brand isolation...');
console.log(`[check-brand] Protected Name: "${BRAND.NAME}"`);

// 1. Verify manifest.json matches brand.js
const manifestPath = path.join(rootDir, 'manifest.json');
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.name !== BRAND.NAME) {
    console.error(`[check-brand] Manifest name mismatch! Expected "${BRAND.NAME}", got "${manifest.name}"`);
    process.exit(1);
  }
  if (manifest.version !== BRAND.VERSION) {
    console.error(`[check-brand] Manifest version mismatch! Expected "${BRAND.VERSION}", got "${manifest.version}"`);
    process.exit(1);
  }
}

// 2. Grep entire repo for BRAND.NAME outside brand.js and manifest.json
const ignoreDirs = new Set(['.git', 'node_modules', 'dist']);
const allowedFiles = new Set([
  path.normalize(path.join(rootDir, 'brand.js')),
  path.normalize(path.join(rootDir, 'manifest.json')),
  path.normalize(path.join(rootDir, 'scripts/check-brand.mjs')),
  path.normalize(path.join(rootDir, 'scripts/make-manifest.mjs'))
]);

const hits = [];

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (ignoreDirs.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else {
      const normalized = path.normalize(fullPath);
      if (allowedFiles.has(normalized)) continue;
      // Search file content
      try {
        const text = fs.readFileSync(fullPath, 'utf8');
        if (text.includes(BRAND.NAME)) {
          const lines = text.split('\n');
          lines.forEach((line, idx) => {
            if (line.includes(BRAND.NAME)) {
              hits.push({ file: path.relative(rootDir, fullPath), line: idx + 1, text: line.trim() });
            }
          });
        }
      } catch (e) {}
    }
  }
}

walk(rootDir);

if (hits.length > 0) {
  console.error(`[check-brand] FAILED: Found ${hits.length} unauthorized occurrences of "${BRAND.NAME}" outside brand.js:`);
  hits.forEach(h => console.error(`  - ${h.file}:${h.line} -> ${h.text}`));
  process.exit(1);
}

console.log('[check-brand] PASSED: No hardcoded brand strings found outside brand.js.');
