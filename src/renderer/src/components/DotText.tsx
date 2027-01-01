/**
 * Цифры светодиодными точками, как на табло: каждая — матрица 5×7, горящие точки яркие,
 * негорящие еле видны. Буквы и единицы («ч», «мин», «ГБ») остаются обычным текстом рядом.
 * Для экранных дикторов вся строка читается как обычный текст.
 */

import { bitDotPaths } from '../lib/svg-dots'

const H = 7

// Строки матрицы сверху вниз: 1 — точка горит
const GLYPHS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ':': ['0', '0', '1', '0', '1', '0', '0'],
  '.': ['0', '0', '0', '0', '0', '0', '1'],
  ',': ['0', '0', '0', '0', '0', '1', '1'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '-': ['000', '000', '000', '111', '000', '000', '000']
}

const GLYPH_PATHS = Object.fromEntries(
  Object.entries(GLYPHS).map(([ch, rows]) => [ch, { w: rows[0].length, ...bitDotPaths(rows, 0.44) }])
)

function Glyph({ ch }: { ch: string }) {
  const { w, on, off } = GLYPH_PATHS[ch]
  return (
    <svg className="dot-glyph" viewBox={`0 0 ${w} ${H}`} style={{ width: `${(w / H) * 1}em` }} aria-hidden>
      {off && <path d={off} className="dot-off" />}
      {on && <path d={on} className="dot-on" />}
    </svg>
  )
}

/** Строка, где цифры и знаки «: . , % -» рисуются точками, остальное — обычным текстом */
export function DotText({ text, className = '' }: { text: string | number; className?: string }) {
  const s = String(text)
  const parts: React.ReactNode[] = []
  let plain = ''
  const flush = () => {
    if (plain) parts.push(<span key={`t${parts.length}`} className="dot-unit">{plain}</span>)
    plain = ''
  }
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    // Точка и запятая рисуются точками только между цифрами — «мин.» и «г.» остаются текстом
    const between = /\d/.test(s[i - 1] ?? '') && /\d/.test(s[i + 1] ?? '')
    if (GLYPHS[ch] && (/[\d:%]/.test(ch) || between)) {
      flush()
      parts.push(<Glyph key={`g${i}`} ch={ch} />)
    } else plain += ch
  }
  flush()
  return (
    <span className={`dot-text ${className}`} role="img" aria-label={s}>
      {parts}
    </span>
  )
}

