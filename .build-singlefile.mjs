import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');

const m = html.match(/<script[^>]*src="\.\/assets\/([^"]+\.js)"[^>]*><\/script>/);
if (!m) throw new Error('bundle script not found in dist/index.html');

const js = fs.readFileSync(path.join(dist, 'assets', m[1]), 'utf8');
if (/<\/script|<!--/.test(js)) throw new Error('bundle contains HTML-breaking sequences');

html = html.replace(
  /content="default-src 'self'; script-src 'self'; /,
  "content=\"default-src 'self'; script-src 'self' 'unsafe-inline'; ",
);
html = html.replace(m[0], () => `<script type="module">\n${js}\n</script>`);

const guardTag = '<script src="./boot-guard.js"></script>';
if (html.includes(guardTag)) {
  const guard = fs.readFileSync(path.resolve('public/boot-guard.js'), 'utf8');
  if (/<\/script|<!--/.test(guard)) throw new Error('boot guard contains HTML-breaking sequences');
  html = html.replace(guardTag, () => `<script>\n${guard}\n</script>`);
}

const out = path.resolve('Blacksite.html');
fs.writeFileSync(out, html);
console.log('wrote', out, (html.length / 1024 / 1024).toFixed(2) + ' MB');
