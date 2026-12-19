// Compact 5x7 bitmap font used for the header name.
const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
};

export function glyph(ch) {
  return GLYPHS[ch] || ['00000', '00000', '00000', '00000', '00000', '00000', '00000'];
}

export function nameCells(text) {
  const cells = [];
  [...text].forEach((ch, i) => {
    const rows = glyph(ch);
    rows.forEach((row, y) => {
      [...row].forEach((bit, x) => {
        if (bit === '1') cells.push({ x: i * 6 + x, y, letter: i });
      });
    });
  });
  return { cells, cols: text.length * 6 - 1, rows: 7 };
}
