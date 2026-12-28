import QRCode from 'qrcode/lib/core/qrcode.js';

// Two looks for the same link. "standard" is the plain code, best for printing. "invader" puts a classic 8-bit
// invader in the middle: it uses the highest error-correction level so the code still scans with the middle
// covered, which makes the code denser, so print it a little larger.
export const qrStyles = ['standard', 'invader'];

const invader = [
  '..#.....#..',
  '...#...#...',
  '..#######..',
  '.##.###.##.',
  '###########',
  '#.#######.#',
  '#.#.....#.#',
  '...##.##...',
];
const spriteWidth = invader[0].length;
const spriteHeight = invader.length;
const spriteMargin = 2; // empty modules around the sprite, so it stands out from the data
const minInvaderVersion = 6; // smallest code with room for the sprite (41 x 41 modules)
const maxCoverage = 0.12; // never hide more than this share of the code

export function qrSvg(url, style = 'standard') {
  const stamp = style === 'invader';
  const covered = (spriteWidth + 2 * spriteMargin) * (spriteHeight + 2 * spriteMargin);
  let { modules } = QRCode.create(url, { errorCorrectionLevel: stamp ? 'H' : 'M' });
  // A short link makes a small code with no room for the sprite: use a larger code instead of dropping it.
  if (stamp && covered > modules.size ** 2 * maxCoverage) {
    ({ modules } = QRCode.create(url, { errorCorrectionLevel: 'H', version: minInvaderVersion }));
  }
  const count = modules.size;
  const drawSprite = stamp && covered <= count * count * maxCoverage;
  const left = Math.floor((count - spriteWidth) / 2);
  const top = Math.floor((count - spriteHeight) / 2);

  function dark(row, column) {
    if (drawSprite
      && row >= top - spriteMargin && row < top + spriteHeight + spriteMargin
      && column >= left - spriteMargin && column < left + spriteWidth + spriteMargin) {
      return invader[row - top]?.[column - left] === '#';
    }
    return Boolean(modules.get(row, column));
  }

  const quietZone = 4;
  const size = count + 2 * quietZone;
  const rectangles = [];
  for (let row = 0; row < count; row++) {
    let column = 0;
    while (column < count) {
      if (!dark(row, column)) {
        column++;
        continue;
      }
      const start = column;
      while (column < count && dark(row, column)) column++;
      rectangles.push(`<rect x="${start + quietZone}" y="${row + quietZone}" width="${column - start}" height="1"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}mm" height="${size}mm" viewBox="0 0 ${size} ${size}"><g fill="#000">${rectangles.join('')}</g></svg>`;
}
