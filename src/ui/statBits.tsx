import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { sampleNote } from '../domain/coverage'
import type { Group } from '../domain/stats'
import type { SeatOutcome } from '../domain/insights'
import { formatDuration } from '../domain/time'
import { Empty, Ratio } from './common'

/** 탑승마다 한 번씩만 센 착석 결과. 모르는 기록도 자리를 차지하게 두어 비율이 부풀지 않는다 */
export function SeatOutcomeBar({ o, total }: { o: SeatOutcome; total: number }) {
  const parts = [
    ['start', '처음부터 앉음', o.fromStart],
    ['mid', '도중에 앉음', o.midway],
    ['stood', '끝까지 서서', o.stoodAll],
    ['unknown', '모름', o.unknown],
  ] as const
  const time = o.standingMinutes + o.seatedMinutes
  return (
    <>
      <div className="outcome-bar" aria-hidden="true">
        {parts.map(([k, , n]) => n > 0 && <span key={k} className={k} style={{ flexGrow: n }} />)}
      </div>
      <ul className="outcome-key">
        {parts.map(([k, label, n]) => (k !== 'unknown' || n > 0) && (
          <li key={k}>
            <i className={k} aria-hidden="true" />
            <span>{label}</span>
            <strong>{Math.round((n / total) * 100)}%</strong>
            <span className="muted">{n}번</span>
          </li>
        ))}
      </ul>
      {time > 0 && (
        <p className="outcome-time">
          탄 시간의 <strong>{Math.round((o.seatedMinutes / time) * 100)}%</strong>를 앉아서 갔습니다. <span className="muted">앉아서 {formatDuration(o.seatedMinutes)}, 서서 {formatDuration(o.standingMinutes)} (시각을 모두 아는 {o.timed}번 기준)</span>
        </p>
      )}
    </>
  )
}

export function Bars({ items, max }: { items: Array<{ key: string; count: number }>; max?: number }) {
  const m = max ?? Math.max(1, ...items.map((i) => i.count))
  return (
    <ul className="bars">
      {items.map((i) => (
        <li key={i.key}>
          <span className="bar-label">{i.key}</span>
          <span className="bar">
            <span style={{ width: `${(i.count / m) * 100}%` }} />
          </span>
          <span className="bar-n">{i.count}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * 착석 지표 카드. 비율과 막대를 먼저, 그 아래에 '몇 건을 판정했고 몇 건이 빠졌는지'를 보여 준다.
 * 표본이 적은 비율은 경고를 숫자보다 먼저, 더 크게 보여 준다.
 */
export function SeatMetric(props: { title: string; num: number; den: number; total: number; def: string; reasons: Array<[string, number]>; bias?: string }) {
  const { title, num, den, total } = props
  const note = sampleNote(den, total)
  const pct = den === 0 ? null : Math.round((num / den) * 100)
  const excludedReasons = props.reasons.filter(([, n]) => n > 0)
  return (
    <div className={`metric ${note.insufficient ? 'is-weak' : ''}`}>
      <dt>{title}</dt>
      {note.insufficient && (
        <dd className="caution strong">
          <TriangleAlert size={14} className="inline-icon" /> 표본 부족 ({den}건) — 해석 주의
        </dd>
      )}
      <dd className={`value ${note.insufficient ? 'dim' : ''}`}>
        {pct === null ? (
          <span className="muted">표본 없음</span>
        ) : (
          <>
            <strong>{pct}%</strong>{' '}
            <span className="muted">
              ({num}/{den})
            </span>
          </>
        )}
      </dd>
      {pct !== null && <dd className="meter" aria-hidden="true"><span style={{ width: `${pct}%` }} /></dd>}
      <dd className="coverage">
        판정 가능 <strong>{den}건</strong> / 전체 {total}건 · 제외 <strong>{note.excluded}건</strong>
      </dd>
      {!note.insufficient && note.partial && (
        <dd className="caution">
          <TriangleAlert size={14} className="inline-icon" /> 전체의 {note.coveragePct}%만 판정 — 전체 착석률로 읽지 마세요{props.bias ? ` (${props.bias})` : ''}
        </dd>
      )}
      <dd>
        <details>
          <summary>계산 기준{note.excluded > 0 ? `과 제외된 ${note.excluded}건의 이유` : ''}</summary>
          <p className="def">{props.def}</p>
          {excludedReasons.length > 0 && (
            <>
              <ul className="plain small">
                {excludedReasons.map(([label, n]) => (
                  <li key={label}>
                    {label}: {n}건
                  </li>
                ))}
              </ul>
              <p className="hint">제외된 기록은 ‘서서 감’도 ‘앉아서 감’도 아닌 미확인으로 두며 어느 쪽 통계에도 넣지 않습니다.</p>
            </>
          )}
        </details>
      </dd>
    </div>
  )
}

/** 그룹별 탑승 수와 착석률 표 */
export function GroupTable({ groups, limit = 10, labelOf }: { groups: Group[]; limit?: number; labelOf?: (k: string) => string }) {
  const [showAll, setShowAll] = useState(false)
  if (groups.length === 0) return <Empty>표시할 데이터가 없습니다. (값이 기록된 탑승만 집계합니다)</Empty>
  return (
    <div className="table" role="table">
      <div className="tr th" role="row">
        <span role="columnheader">구분</span>
        <span role="columnheader">탑승</span>
        <span role="columnheader">즉시 착석</span>
        <span role="columnheader">한 번이라도</span>
      </div>
      {groups.slice(0, showAll ? undefined : limit).map((g) => (
        <div className="tr" role="row" key={g.key}>
          <span role="cell" className="k">
            {labelOf ? labelOf(g.key) : g.key}
            {g.count < 5 && <em className="small-n">표본 적음</em>}
          </span>
          <span role="cell">{g.count}</span>
          <span role="cell">
            <Ratio num={g.seat.immediate.num} den={g.seat.immediate.den} />
          </span>
          <span role="cell">
            <Ratio num={g.seat.everSeated.num} den={g.seat.everSeated.den} />
          </span>
        </div>
      ))}
      {groups.length > limit && <button type="button" className="btn-small" onClick={() => setShowAll(!showAll)}>{showAll ? '접기' : `전체 ${groups.length}개 보기`}</button>}
    </div>
  )
}
