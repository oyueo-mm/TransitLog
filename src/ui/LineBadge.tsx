import type { CSSProperties } from 'react'
import { lineColor } from '../domain/lineColors'
import type { Mode } from '../domain/types'

/** 노선 색을 CSS 변수로 넘긴다. 화면에 칠하는 방식(어두운 테마의 밝기 등)은 CSS 가 정한다 */
export function lineVar(line: string | null | undefined, mode: Mode = 'subway'): CSSProperties {
  return { '--line': lineColor(line ?? null, mode) } as CSSProperties
}

/** 안내판처럼 노선 색으로 칠한 이름표 */
export function LineBadge({ line, mode = 'subway' }: { line: string | null | undefined; mode?: Mode }) {
  return (
    <span className={`line-badge ${line ? '' : 'is-unknown'}`} style={lineVar(line, mode)}>
      {line ?? (mode === 'subway' ? '노선 미기록' : '버스 번호 미기록')}
    </span>
  )
}
