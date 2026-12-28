import { inkFor } from './color.js';

// Occasion themes. A card set to one of these shows its colors, headline and pixel art to the recipient.
// To add one, copy an entry: pick an id (lowercase letters and digits), two colors (the gift card fades from
// `accent` to `end`; both must keep white or dark text readable, which the tests check), a headline, a short
// prompt, and a sprite drawn with # (filled) and . (empty). Sprites can be any width but every row must match.
export const occasions = [
  {
    id: 'christmas', name: 'Christmas', accent: '#b91c1c', end: '#14532d',
    headline: 'Merry Christmas!', prompt: 'Tap the button to open your present.',
    sprite: [
      '.....#.....',
      '....###....',
      '...#####...',
      '....###....',
      '...#####...',
      '..#######..',
      '...#####...',
      '..#######..',
      '.#########.',
      '....###....',
      '....###....',
    ],
  },
  {
    id: 'birthday', name: 'Birthday', accent: '#db2777', end: '#6d28d9',
    headline: 'Happy Birthday!', prompt: 'Tap the button to open your gift.',
    sprite: [
      '.#...#...#.',
      '.#...#...#.',
      '.#...#...#.',
      '.#########.',
      '###########',
      '#.#.#.#.#.#',
      '###########',
      '###########',
      '###########',
    ],
  },
  {
    id: 'valentines', name: 'Valentine’s Day', accent: '#be123c', end: '#831843',
    headline: 'Happy Valentine’s Day!', prompt: 'Tap the button to open your gift.',
    sprite: [
      '..###...###..',
      '.#####.#####.',
      '#############',
      '#############',
      '#############',
      '.###########.',
      '..#########..',
      '...#######...',
      '....#####....',
      '.....###.....',
      '......#......',
    ],
  },
  {
    id: 'halloween', name: 'Halloween', accent: '#c2410c', end: '#1c1917',
    headline: 'Happy Halloween!', prompt: 'Tap the button, if you dare.',
    sprite: [
      '.....##....',
      '......#....',
      '..#######..',
      '.#########.',
      '###.###.###',
      '###.###.###',
      '#####.#####',
      '#.#######.#',
      '##.#.#.#.##',
      '.#########.',
      '..#######..',
    ],
  },
  {
    id: 'newyear', name: 'New Year’s', accent: '#a16207', end: '#1e293b',
    headline: 'Happy New Year!', prompt: 'Tap the button to open your gift.',
    sprite: [
      '.....#.....',
      '.....#.....',
      '..#..#..#..',
      '...#.#.#...',
      '....###....',
      '#####.#####',
      '....###....',
      '...#.#.#...',
      '..#..#..#..',
      '.....#.....',
      '.....#.....',
    ],
  },
  {
    id: 'thanksgiving', name: 'Thanksgiving', accent: '#b45309', end: '#7c2d12',
    headline: 'Happy Thanksgiving!', prompt: 'Tap the button to open your gift.',
    sprite: [
      '.....#.....',
      '....###....',
      '.#..###..#.',
      '.####.####.',
      '..#######..',
      '#.#######.#',
      '#####.#####',
      '.#########.',
      '..#######..',
      '.....#.....',
      '.....#.....',
    ],
  },
  {
    id: 'anniversary', name: 'Anniversary', accent: '#7e22ce', end: '#be185d',
    headline: 'Happy Anniversary!', prompt: 'Tap the button to open your gift.',
    sprite: [
      '..#######..',
      '.#########.',
      '###########',
      '###########',
      '.#########.',
      '..#######..',
      '...#####...',
      '....###....',
      '.....#.....',
    ],
  },
  {
    id: 'congratulations', name: 'Congratulations', accent: '#0f766e', end: '#1d4ed8',
    headline: 'Congratulations!', prompt: 'Tap the button to open your gift.',
    sprite: [
      '###########',
      '#.#######.#',
      '#.#######.#',
      '.#.#####.#.',
      '..#.###.#..',
      '....###....',
      '.....#.....',
      '.....#.....',
      '....###....',
      '...#####...',
    ],
  },
].map(occasion => ({ ...occasion, ink: inkFor(occasion.accent), endInk: inkFor(occasion.end) }));

export const occasionById = id => occasions.find(occasion => occasion.id === id);

// Pixel art as inline SVG (the Content-Security-Policy allows no external images). Drawn in the current text color.
export function spriteSvg(rows) {
  const rects = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      if (row[x] !== '#') { x++; continue; }
      const start = x;
      while (row[x] === '#') x++;
      rects.push(`<rect x="${start}" y="${y}" width="${x - start}" height="1"/>`);
    }
  });
  return `<svg viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" fill="currentColor" aria-hidden="true" focusable="false">${rects.join('')}</svg>`;
}
