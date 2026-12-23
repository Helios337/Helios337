// Reads the width and height of a picture from its first bytes.

export function dimensions(b) {
  const text = (from, to) => b.subarray(from, to).toString('latin1');
  if (text(1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (text(0, 3) === 'GIF') return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') {
    const kind = text(12, 16);
    if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
    if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (kind === 'VP8L') { const bits = b.readUInt32LE(21); return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]; }
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let turned = false;
    for (let at = 2; at + 9 < b.length;) {
      if (b[at] !== 0xff) { at += 1; continue; }
      const mark = b[at + 1];
      if (mark === 0xff || mark === 0x01 || (mark >= 0xd0 && mark <= 0xd8)) { at += mark === 0xff ? 1 : 2; continue; }
      if (mark === 0xe1 && text(at + 4, at + 8) === 'Exif') turned = onItsSide(b.subarray(at + 10, at + 2 + b.readUInt16BE(at + 2)));
      if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) {
        const size = [b.readUInt16BE(at + 7), b.readUInt16BE(at + 5)];
        return turned ? size.reverse() : size;
      }
      at += 2 + b.readUInt16BE(at + 2);
    }
  }
  const svg = b.toString('utf8').match(/<svg\b[^>]*>/i)?.[0];
  if (svg) {
    const number = (name) => Number(svg.match(new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(?:px)?\\s*["']`, 'i'))?.[1]);
    const box = svg.match(/\sviewBox\s*=\s*["']([^"']+)["']/i)?.[1].trim().split(/[\s,]+/).map(Number);
    const size = [number('width') || box?.[2], number('height') || box?.[3]];
    if (size.every((n) => n > 0)) return size.map(Math.round);
  }
  throw new Error('This is not a picture that can be measured.');
}

/** Phone photos are often stored on their side, with a note that says so. */
function onItsSide(exif) {
  const little = exif.toString('latin1', 0, 2) === 'II';
  const two = (at) => (little ? exif.readUInt16LE(at) : exif.readUInt16BE(at)), four = (at) => (little ? exif.readUInt32LE(at) : exif.readUInt32BE(at));
  try {
    const start = four(4);
    for (let i = 0; i < two(start); i += 1) if (two(start + 2 + i * 12) === 0x0112) return two(start + 10 + i * 12) >= 5;
  } catch { /* a note cut short says nothing */ }
  return false;
}

export async function sizeOf(address) {
  const answer = await fetch(address, { headers: { Range: 'bytes=0-262143' } });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status} for ${address}`);
  return dimensions(Buffer.from(await answer.arrayBuffer()));
}
