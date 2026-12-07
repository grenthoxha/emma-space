const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');

function bumpVersion() {
  const swPath = path.join(root, 'sw.js');
  const sw = fs.readFileSync(swPath, 'utf8');
  const match = sw.match(/emma-space-v(\d+)-/);
  if (!match) throw Error('Could not find cache version in sw.js');
  const prev = Number(match[1]);
  const next = prev + 1;
  fs.writeFileSync(
    swPath,
    sw
      .replace(new RegExp(`emma-space-v${prev}-`, 'g'), `emma-space-v${next}-`)
      .replace(new RegExp(`\\?v=${prev}\\b`, 'g'), `?v=${next}`)
  );
  for (const htmlFile of ['index.html', 'admin.html']) {
    const filePath = path.join(root, htmlFile);
    const content = fs.readFileSync(filePath, 'utf8');
    fs.writeFileSync(filePath, content.replace(new RegExp(`\\?v=${prev}\\b`, 'g'), `?v=${next}`));
  }
  console.log(`Bumped cache/query version: v${prev} -> v${next}`);
}

function syncDist() {
  const shell = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const files = [
    ...new Set([
      '.nojekyll',
      'sw.js',
      ...[...shell.matchAll(/"\.\/([^"\n]*)"/g)].map(m => m[1].split('?')[0] || 'index.html')
    ])
  ];
  let copied = 0;
  for (const file of files) {
    const source = path.join(root, file);
    const target = path.join(dist, file);
    if (!fs.existsSync(source)) throw Error('Missing source asset: ' + file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const data = fs.readFileSync(source);
    if (!fs.existsSync(target) || !fs.readFileSync(target).equals(data)) {
      fs.writeFileSync(target, data);
      copied++;
    }
  }
  console.log(`Synced ${files.length} offline assets to dist/ (${copied} updated).`);
}

if (process.argv.includes('--bump')) bumpVersion();
syncDist();
