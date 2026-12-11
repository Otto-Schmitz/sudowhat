/** Bits 1..9 representam os dígitos. O bit 0 fica livre. */
export const ALL_MASK = 0x3fe;

export function popcount(n: number): number {
  let c = 0;
  let x = n;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

export function onlyDigit(mask: number): number {
  return 31 - Math.clz32(mask);
}

export function digitBits(mask: number): number[] {
  const out: number[] = [];
  for (let d = 1; d <= 9; d++) {
    if (mask & (1 << d)) out.push(d);
  }
  return out;
}
