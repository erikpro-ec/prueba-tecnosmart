// Genera dist/marcador.txt (bookmarklet) e instalar.html a partir de src/exportador.js
// Uso: node build.js   (requiere terser: npm i -g terser, o TERSER=/ruta/terser)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const dir = __dirname;
const src = path.join(dir, 'src/exportador.js');
const terser = process.env.TERSER || 'terser';
const min = execFileSync(terser, [src, '-c', '-m', '--comments', 'false'], { encoding: 'utf8' }).trim();
const bm = 'javascript:' + min.replace(/%/g, '%25').replace(/\n/g, ' ');
fs.mkdirSync(path.join(dir, 'dist'), { recursive: true });
fs.writeFileSync(path.join(dir, 'dist/marcador.txt'), bm);
const tpl = fs.readFileSync(path.join(dir, 'instalar.template.html'), 'utf8');
const escHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
fs.writeFileSync(path.join(dir, 'instalar.html'), tpl.replace('{{BOOKMARKLET}}', escHtml(bm)).replace('{{SIZE}}', Math.round(bm.length / 1024) + ' KB'));
console.log('Marcador:', bm.length, 'caracteres');
