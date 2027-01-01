/** Не пересекающиеся точки одного цвета можно нарисовать одним SVG path.
 * Две дуги дают ту же окружность, что и circle, без отдельного DOM-узла на точку. */
export function circlePath(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
}

export function bitDotPaths(rows: string[], r: number): { on: string; off: string } {
  const paths = { on: '', off: '' }
  rows.forEach((row, y) => {
    [...row].forEach((bit, x) => {
      paths[bit === '1' ? 'on' : 'off'] += circlePath(x + 0.5, y + 0.5, r)
    })
  })
  return paths
}
