// Puts images side by side for a quick look: node tools/sheet.js out.jpg size a.png b.png ...
import sharp from 'sharp';

const [out, sizeText, ...files] = process.argv.slice(2);
const size = Number(sizeText);
const cols = Math.min(files.length, Math.floor(1800 / size));
const rows = Math.ceil(files.length / cols);
const composite = await Promise.all(files.map(async (file, i) => ({
  input: await sharp(file).resize(size, size, { fit: 'contain', background: '#ddd' }).flatten({ background: '#ddd' }).toBuffer(),
  left: (i % cols) * size, top: Math.floor(i / cols) * size,
})));
await sharp({ create: { width: cols * size, height: rows * size, channels: 3, background: '#ddd' } })
  .composite(composite).jpeg({ quality: 85 }).toFile(out);
