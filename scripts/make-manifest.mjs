// Manifest Generator & Synchronizer (Chrome vs Firefox vs Universal)
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const manifestPath = path.join(rootDir, 'manifest.json');
const brandPath = path.join(rootDir, 'brand.js');

// Read BRAND metadata from brand.js
const brandCode = fs.readFileSync(brandPath, 'utf8');
const brandMatch = brandCode.match(/const BRAND = ({[\s\S]*?});/);
if (!brandMatch) {
  console.error('[make-manifest] Could not parse BRAND from brand.js');
  process.exit(1);
}
const BRAND = eval('(' + brandMatch[1] + ')');

const args = process.argv.slice(2);
const target = args.find(a => a.startsWith('--target='))?.split('=')[1] || 'chrome';
const isCheck = args.includes('--check');

// Read base manifest
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

// Inject centralized brand fields
manifest.name = BRAND.NAME;
manifest.short_name = BRAND.SHORT_NAME;
manifest.description = BRAND.DESCRIPTION;
manifest.version = BRAND.VERSION;
if (!manifest.browser_specific_settings) manifest.browser_specific_settings = {};
if (!manifest.browser_specific_settings.gecko) manifest.browser_specific_settings.gecko = {};
manifest.browser_specific_settings.gecko.id = BRAND.FIREFOX_ID;

if (target === 'chrome') {
  if (manifest.background && manifest.background.scripts) {
    delete manifest.background.scripts;
  }
} else if (target === 'firefox') {
  manifest.background = {
    scripts: [
      'shim.js',
      'formats/markdown.js',
      'formats/json.js',
      'formats/text.js',
      'formats/html.js',
      'formats/pdf.js',
      'formats/zip.js',
      'formats/docx.js',
      'background.js'
    ]
  };
}

if (isCheck) {
  console.log('[make-manifest] Checking manifest validity for:', target);
  let valid = true;
  if (manifest.name !== BRAND.NAME) {
    console.error(`Mismatch name: ${manifest.name} !== ${BRAND.NAME}`);
    valid = false;
  }
  if (manifest.version !== BRAND.VERSION) {
    console.error(`Mismatch version: ${manifest.version} !== ${BRAND.VERSION}`);
    valid = false;
  }
  if (manifest.browser_specific_settings?.gecko?.id !== BRAND.FIREFOX_ID) {
    console.error(`Mismatch gecko id`);
    valid = false;
  }
  if (!valid) process.exit(1);
  console.log('[make-manifest] Manifest schema valid.');
} else {
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`[make-manifest] Generated clean manifest.json from brand.js for target: ${target}`);
}
