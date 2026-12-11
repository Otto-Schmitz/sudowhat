import { describe, expect, it } from 'vitest';
import { analyze } from '../src/core/logic';
import { countSolutions, isValidAssignment } from '../src/core/solver';
import { classicRegionGrid, compile } from '../src/core/variants';

/** Padrão clássico: cada linha, coluna e bloco 3x3 é uma permutação de 1..9. */
function baseSolution(): number[] {
  const grid = new Array<number>(81);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      grid[r * 9 + c] = ((c + r * 3 + Math.floor(r / 3)) % 9) + 1;
    }
  }
  return grid;
}

describe('solver', () => {
  const classic = compile('classic', classicRegionGrid());
  const solution = baseSolution();

  it('aceita uma grade completa válida e conta uma solução', () => {
    expect(isValidAssignment(solution, classic)).toBe(true);
    const result = countSolutions(solution, classic, 2);
    expect(result.capped).toBe(false);
    expect(result.count).toBe(1);
  });

  it('rejeita duplicata na linha', () => {
    const bad = solution.slice();
    bad[1] = bad[0]!;
    expect(isValidAssignment(bad, classic)).toBe(false);
    expect(countSolutions(bad, classic, 2).count).toBe(0);
  });

  it('para em duas soluções numa grade vazia', () => {
    const empty = new Array<number>(81).fill(0);
    const result = countSolutions(empty, classic, 2);
    expect(result.capped).toBe(false);
    expect(result.count).toBe(2);
  });

  it('mantém unicidade ao apagar uma pista de uma grade cheia', () => {
    const partial = solution.slice();
    partial[0] = 0;
    expect(countSolutions(partial, classic, 2).count).toBe(1);
    const graded = analyze(partial, classic);
    expect(graded.solved).toBe(true);
    expect(graded.level).toBe(0);
    expect(Array.from(graded.values)).toEqual(solution);
  });

  it('conta pelo menos duas soluções quando dois rótulos podem trocar', () => {
    const clues = solution.map((value) => (value <= 2 ? 0 : value));
    const result = countSolutions(clues, classic, 2);
    expect(result.capped).toBe(false);
    expect(result.count).toBe(2);
  });

  it('rejeita quebra de diagonal e de anti-cavalo', () => {
    const diagonal = compile('diagonal', classicRegionGrid());
    const broken = solution.slice();
    broken[10] = broken[0]!;
    expect(countSolutions(broken, diagonal, 2).count).toBe(0);

    const knight = compile('antiknight', classicRegionGrid());
    const attack = solution.slice();
    attack[11] = attack[0]!;
    expect(isValidAssignment(attack, knight)).toBe(false);
    expect(countSolutions(attack, knight, 2).count).toBe(0);
  });
});
