export const DRISHO_MARK_GRID = [
  "░▒▓███████▓▒░ ",
  "░▒▓█▓▒░░▒▓█▓▒░",
  "░▒▓█▓▒░░▒▓█▓▒░",
  "░▒▓█▓▒░░▒▓█▓▒░",
  "░▒▓█▓▒░░▒▓█▓▒░",
  "░▒▓█▓▒░░▒▓█▓▒░",
  "░▒▓███████▓▒░ ",
] as const;

export const DRISHO_WORDMARK_GRID = [
  "░▒▓███████▓▒░ ░▒▓███████▓▒░ ░▒▓█▓▒░░▒▓███████▓▒░ ░▒▓█▓▒░░▒▓█▓▒░ ░▒▓██████▓▒░ ",
  "░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░       ░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░",
  "░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░       ░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░",
  "░▒▓█▓▒░░▒▓█▓▒░░▒▓███████▓▒░ ░▒▓█▓▒░ ░▒▓██████▓▒░ ░▒▓████████▓▒░░▒▓█▓▒░░▒▓█▓▒░",
  "░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░       ░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░",
  "░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░       ░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░",
  "░▒▓███████▓▒░ ░▒▓█▓▒░░▒▓█▓▒░░▒▓█▓▒░░▒▓███████▓▒░ ░▒▓█▓▒░░▒▓█▓▒░ ░▒▓██████▓▒░ ",
] as const;

export const DRISHO_CELL_OPACITY: Record<string, number> = {
  "█": 1,
  "▓": 0.72,
  "▒": 0.38,
  "░": 0.16,
};

export interface DitherCell {
  key: string;
  x: number;
  y: number;
  opacity: number;
  delayMs: number;
}

export function buildGridCells(grid: readonly string[], cellW = 6, cellH = 10): DitherCell[] {
  const cells: DitherCell[] = [];
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      const opacity = DRISHO_CELL_OPACITY[ch];
      if (opacity === undefined) continue;
      // Deterministic hash so splash cells dither in organically without hydration mismatch
      const hash = ((c * 73 + r * 179 + (c ^ r) * 31) % 23) / 22;
      const delayMs = Math.round(hash * 460 + (1 - opacity) * 80);
      cells.push({
        key: `${r}-${c}`,
        x: c * cellW + 0.25,
        y: r * cellH + 0.45,
        opacity,
        delayMs,
      });
    }
  }
  return cells;
}

export const DRISHO_WORDMARK_CELLS = buildGridCells(DRISHO_WORDMARK_GRID);
export const DRISHO_MARK_CELLS = buildGridCells(DRISHO_MARK_GRID);

