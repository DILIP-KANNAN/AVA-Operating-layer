const fs = require('fs');
const path = require('path');

const pkgPath = path.join(__dirname, '..', 'node_modules', 'whisper.rn', 'package.json');

try {
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (!pkg.exports || !pkg.exports['.']) {
      pkg.exports = pkg.exports || {};
      pkg.exports['.'] = {
        types: './lib/typescript/index.d.ts',
        import: './lib/module/index.js',
        default: './lib/commonjs/index.js'
      };
      fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2), 'utf8');
      console.log('[AVA] Successfully patched whisper.rn exports');
    }
  }
} catch (e) {
  console.warn('[AVA] Warning: Could not patch whisper.rn package.json:', e.message);
}
