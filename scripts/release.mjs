// Release Packaging Script (R0-1)
// Builds: dist/<SLUG>-<VERSION>-chromium.zip, -firefox.zip, -firefox.xpi, -source.zip
import fs from 'node:fs';
import path from 'node:path';

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[i] = c;
}
function crc32(b) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ b[i]) & 0xFF];
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function createZip(files) {
  const enc = new TextEncoder();
  const fileEntries = files.map(f => {
    const nameBytes = enc.encode(f.name.replace(/\\/g, '/'));
    const dataBytes = (f.content instanceof Uint8Array)
      ? f.content
      : ((typeof f.content === 'string') ? enc.encode(f.content) : Buffer.from(f.content));
    return { nameBytes, dataBytes, crc: crc32(dataBytes), size: dataBytes.length };
  });

  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;

  let totalSize = 0;
  fileEntries.forEach(fe => {
    fe.localOffset = totalSize;
    totalSize += 30 + fe.nameBytes.length + fe.dataBytes.length;
  });

  const cdOffset = totalSize;
  let cdSize = 0;
  fileEntries.forEach(fe => {
    cdSize += 46 + fe.nameBytes.length;
  });
  totalSize += cdSize + 22;

  const buf = new Uint8Array(totalSize);
  const view = new DataView(buf.buffer);
  let pos = 0;

  fileEntries.forEach(fe => {
    view.setUint32(pos, 0x04034b50, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, 0x0800, true);
    view.setUint16(pos + 8, 0, true);
    view.setUint16(pos + 10, dosTime, true);
    view.setUint16(pos + 12, dosDate, true);
    view.setUint32(pos + 14, fe.crc, true);
    view.setUint32(pos + 18, fe.size, true);
    view.setUint32(pos + 22, fe.size, true);
    view.setUint16(pos + 26, fe.nameBytes.length, true);
    view.setUint16(pos + 28, 0, true);
    pos += 30;
    buf.set(fe.nameBytes, pos);
    pos += fe.nameBytes.length;
    buf.set(fe.dataBytes, pos);
    pos += fe.dataBytes.length;
  });

  fileEntries.forEach(fe => {
    view.setUint32(pos, 0x02014b50, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, 20, true);
    view.setUint16(pos + 8, 0x0800, true);
    view.setUint16(pos + 10, 0, true);
    view.setUint16(pos + 12, dosTime, true);
    view.setUint16(pos + 14, dosDate, true);
    view.setUint32(pos + 16, fe.crc, true);
    view.setUint32(pos + 20, fe.size, true);
    view.setUint32(pos + 24, fe.size, true);
    view.setUint16(pos + 28, fe.nameBytes.length, true);
    view.setUint16(pos + 30, 0, true);
    view.setUint16(pos + 32, 0, true);
    view.setUint16(pos + 34, 0, true);
    view.setUint16(pos + 36, 0, true);
    view.setUint32(pos + 38, 0, true);
    view.setUint32(pos + 42, fe.localOffset, true);
    pos += 46;
    buf.set(fe.nameBytes, pos);
    pos += fe.nameBytes.length;
  });

  view.setUint32(pos, 0x06054b50, true);
  view.setUint16(pos + 4, 0, true);
  view.setUint16(pos + 6, 0, true);
  view.setUint16(pos + 8, fileEntries.length, true);
  view.setUint16(pos + 10, fileEntries.length, true);
  view.setUint32(pos + 12, cdSize, true);
  view.setUint32(pos + 16, cdOffset, true);
  view.setUint16(pos + 20, 0, true);

  return buf;
}

const rootDir = process.cwd();
const brandPath = path.join(rootDir, 'brand.js');
const brandCode = fs.readFileSync(brandPath, 'utf8');
const brandMatch = brandCode.match(/const BRAND = ({[\s\S]*?});/);
const BRAND = eval('(' + brandMatch[1] + ')');

const slug = BRAND.SLUG || 'universal-ai-chat-exporter';
const version = BRAND.VERSION || '1.0.0';

const distDir = path.join(rootDir, 'dist');
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
}

// 1. Collect Extension Runtime Files (Strict R0-1 Exclusion list)
// EXCLUDES: fixtures/, docs/, scripts/, dist/, README.md, tests/, package.json, package-lock.json, platforms/_parked
const extensionDirs = ['icons', 'lib', 'platforms', 'popup', 'formats'];
const extensionRootFiles = ['manifest.json', 'background.js', 'content.js', 'shim.js', 'brand.js', 'offscreen.html', 'offscreen.js'];

const extFiles = [];

extensionRootFiles.forEach(file => {
  const fp = path.join(rootDir, file);
  if (fs.existsSync(fp)) {
    extFiles.push({ name: file, content: fs.readFileSync(fp) });
  }
});

function walkExtDir(dir) {
  const fullDir = path.join(rootDir, dir);
  if (!fs.existsSync(fullDir)) return;
  const entries = fs.readdirSync(fullDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '_parked') continue; // Exclude parked platforms
    const relPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkExtDir(relPath);
    } else {
      extFiles.push({
        name: relPath,
        content: fs.readFileSync(path.join(rootDir, relPath))
      });
    }
  }
}

extensionDirs.forEach(walkExtDir);

// 2. Build Chromium ZIP: dist/<SLUG>-<VERSION>-chromium.zip
const chromeManifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
delete chromeManifest.background.scripts;
const chromeFiles = extFiles.map(f => {
  if (f.name === 'manifest.json') {
    return { name: 'manifest.json', content: JSON.stringify(chromeManifest, null, 2) + '\n' };
  }
  return f;
});
const chromeBuffer = Buffer.from(createZip(chromeFiles));
const chromeZipPath = path.join(distDir, `${slug}-${version}-chromium.zip`);
fs.writeFileSync(chromeZipPath, chromeBuffer);

// 3. Build Firefox ZIP & XPI: dist/<SLUG>-<VERSION>-firefox.zip & -firefox.xpi
const firefoxManifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
if (Array.isArray(firefoxManifest.permissions)) {
  firefoxManifest.permissions = firefoxManifest.permissions.filter(p => p !== 'offscreen');
}
firefoxManifest.background = {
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
const firefoxFiles = extFiles.map(f => {
  if (f.name === 'manifest.json') {
    return { name: 'manifest.json', content: JSON.stringify(firefoxManifest, null, 2) + '\n' };
  }
  return f;
});
const firefoxBuffer = Buffer.from(createZip(firefoxFiles));
const firefoxZipPath = path.join(distDir, `${slug}-${version}-firefox.zip`);
const firefoxXpiPath = path.join(distDir, `${slug}-${version}-firefox.xpi`);
fs.writeFileSync(firefoxZipPath, firefoxBuffer);
fs.writeFileSync(firefoxXpiPath, firefoxBuffer); // exact same bytes as firefox.zip

// 4. Build Source ZIP: dist/<SLUG>-<VERSION>-source.zip
const sourceFiles = [];
const sourceExclude = new Set(['.git', 'node_modules', 'dist']);

function walkSource(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (sourceExclude.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(rootDir, full);
    if (entry.isDirectory()) {
      walkSource(full);
    } else {
      sourceFiles.push({ name: rel, content: fs.readFileSync(full) });
    }
  }
}
walkSource(rootDir);

const sourceBuffer = Buffer.from(createZip(sourceFiles));
const sourceZipPath = path.join(distDir, `${slug}-${version}-source.zip`);
fs.writeFileSync(sourceZipPath, sourceBuffer);

console.log(`[release] Created: ${chromeZipPath} (${(chromeBuffer.length / 1024).toFixed(1)} KB)`);
console.log(`[release] Created: ${firefoxZipPath} (${(firefoxBuffer.length / 1024).toFixed(1)} KB)`);
console.log(`[release] Created: ${firefoxXpiPath} (${(firefoxBuffer.length / 1024).toFixed(1)} KB)`);
console.log(`[release] Created: ${sourceZipPath} (${(sourceBuffer.length / 1024).toFixed(1)} KB)`);

// Output full listing of archives
function listArchive(buf, label) {
  console.log(`\n=== Listing for ${label} ===`);
  let pos = 0;
  let count = 0;
  while (pos < buf.length - 4) {
    if (buf.readUInt32LE(pos) === 0x02014b50) {
      const nameLen = buf.readUInt16LE(pos + 28);
      const extraLen = buf.readUInt16LE(pos + 30);
      const commentLen = buf.readUInt16LE(pos + 32);
      const size = buf.readUInt32LE(pos + 24);
      const name = buf.toString('utf8', pos + 46, pos + 46 + nameLen);
      console.log(size.toString().padStart(8), name);
      pos += 46 + nameLen + extraLen + commentLen;
      count++;
    } else {
      pos++;
    }
  }
  console.log(`Total: ${count} files`);
}

listArchive(chromeBuffer, `${slug}-${version}-chromium.zip`);
listArchive(firefoxBuffer, `${slug}-${version}-firefox.zip`);
listArchive(sourceBuffer, `${slug}-${version}-source.zip`);
