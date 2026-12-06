const fs = require('fs'), vm = require('vm'); const h = fs.readFileSync(process.argv[2], 'utf8');
const re = /<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g; let m, n = 0, bad = 0;
while ((m = re.exec(h))) { n++; try { new vm.Script(m[1]); } catch (e) { bad++; console.log('ERROR script', n, e.message); } }
console.log('scripts', n, 'errores', bad);
