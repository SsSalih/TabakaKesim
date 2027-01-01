// Yazı okuma dosyalarını public/ocr içine koyar; böylece uygulama internete çıkmadan okur.
const fs = require('fs');
const path = require('path');

const modules = path.join(__dirname, '..', 'node_modules');
const target = path.join(__dirname, '..', 'public', 'ocr');
fs.mkdirSync(target, { recursive: true });
for (const file of [
  'tesseract.js/dist/worker.min.js',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
]) {
  fs.copyFileSync(path.join(modules, file), path.join(target, path.basename(file)));
}
