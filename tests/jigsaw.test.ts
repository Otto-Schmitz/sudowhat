import { describe, expect, it } from 'vitest';
import { hashSeed, mulberry32 } from '../src/core/rng';
import { classicRegionGrid, generateJigsawRegions, jigsawProblems } from '../src/core/variants';

describe('mapas jigsaw', () => {
  it('gera 9 regiões de 9 células conexas', () => {
    for (let i = 0; i < 20; i++) {
      const rng = mulberry32(hashSeed(`mapa-${i}`));
      const ids = generateJigsawRegions(rng);
      expect(jigsawProblems(ids)).toBeNull();
    }
  });

  it('não devolve sempre o bloco clássico', () => {
    const classic = classicRegionGrid().join(',');
    let irregular = 0;
    for (let i = 0; i < 12; i++) {
      const rng = mulberry32(hashSeed(`forma-${i}`));
      const ids = generateJigsawRegions(rng);
      if (ids.join(',') !== classic) irregular++;
    }
    expect(irregular).toBeGreaterThan(8);
  });
});
