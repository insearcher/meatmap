export const W = 224,
  H = 122,
  DX = 312,
  DY = 164,
  ZMIN = 0.065,
  ZMAX = 1.95;
export const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\u0308/g, '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
