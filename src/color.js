// Small color helpers shared by the page theme and the stylesheet.
export const isColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
export const channels = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
export const mixWith = (hex, target, share) => '#' + channels(hex)
  .map((value, index) => Math.round(value * share + target[index] * (1 - share)).toString(16).padStart(2, '0')).join('');

function luminance(hex) {
  const [r, g, b] = channels(hex).map(value => value / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// White or near-black text, whichever reads better on the color.
export const inkFor = hex => (luminance(hex) > 0.179 ? '#14130f' : '#ffffff');

// WCAG contrast ratio between two colors (1 to 21).
export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
