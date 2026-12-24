import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { MIN_SAMPLE } from '../domain/coverage'
import { dayFlow, journeys, journeyStarts, layoutFlow, monthFlow, routeFlow, seatFlow, type DayFlow, type FlowGraph, type FlowLink, type MonthPoint } from '../domain/flow'
import { lineColor, lineInk } from '../domain/lineColors'
import type { RideRow } from '../domain/stats'
import { formatHm } from '../domain/time'
import type { SeatEvent } from '../domain/types'
import { Chip, Empty, Section } from '../ui/common'
import { LineBadge } from '../ui/LineBadge'

const W = 320
const SEAT = { seated: { label: '앉아서', color: 'var(--flow-sit)' }, standing: { label: '서서', color: 'var(--flow-stand)' }, unknown: { label: '모름', color: 'var(--flow-unk)' } } as const
const SEATS = ['seated', 'standing', 'unknown'] as const

function Key({ items }: { items: Array<[string, string]> }) {
  return (
    <ul className="flow-key">
      {items.map(([label, color]) => (
        <li key={label}>
          <i style={{ background: color }} aria-hidden="true" /> {label}
        </li>
      ))}
    </ul>
  )
}

/** 좌우로 짚으면 값을 읽어 주는 그래프의 공통 조작 (손가락·마우스·방향키) */
function useScrub(count: number, initial: number, toIndex: (x: number) => number) {
  const [picked, setPicked] = useState<number | null>(null)
  const index = Math.min(count - 1, picked ?? initial)
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setPicked(Math.max(0, Math.min(count - 1, toIndex(((e.clientX - r.left) / r.width) * W))))
  }
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    setPicked(Math.max(0, Math.min(count - 1, index + d)))
  }
  return { index, handlers: { onPointerDown: move, onPointerMove: move, onKeyDown: key, tabIndex: 0, role: 'slider', 'aria-valuemin': 0, 'aria-valuemax': count - 1, 'aria-valuenow': index } as const }
}

/** 하루의 흐름: 시간대마다 타고 있던 횟수를 좌석 상태로 나눠 쌓는다 */
function DayFlowChart({ flow }: { flow: DayFlow }) {
  const { points, step } = flow
  const H = 150
  const total = points.map((p) => p.seated + p.standing + p.unknown)
  const max = Math.max(...total)
  const peak = total.indexOf(max)
  const x = (i: number) => ((i + 0.5) / points.length) * W
  const y = (v: number) => H - (v / max) * (H - 6)
  const { index, handlers } = useScrub(points.length, peak, (px) => Math.floor((px / W) * points.length))
  const cur = points[index]
  const seats = SEATS.filter((s) => points.some((p) => p[s] > 0))
  const base = points.map(() => 0)
  const areas = seats.map((s) => {
    const lower = [...base]
    points.forEach((p, i) => (base[i] += p[s]))
    const up = base.map((v, i) => `${x(i)},${y(v)}`)
    const down = lower.map((v, i) => `${x(i)},${y(v)}`).reverse()
    return { s, d: `M${up.join('L')}L${down.join('L')}Z` }
  })
  // 눈금은 화면에 5개 안팎만
  const hours = points.map((p, i) => ({ i, h: p.minute / 60 })).filter((t) => Number.isInteger(t.h))
  const every = Math.max(1, Math.ceil(hours.length / 6))
  const ticks = hours.filter((_, k) => k % every === 0)
  const read = `${formatHm(cur.minute)}~${formatHm((cur.minute + step) % 1440)}`
  const sum = total[index]
  const share = (s: (typeof SEATS)[number]) => Math.round((cur[s] / (sum || 1)) * 100)
  const text = sum ? seats.map((s) => `${SEAT[s].label} ${share(s)}%`).join(', ') : '탑승 없음'
  return (
    <>
      <p className="flow-read" aria-hidden="true">
        <strong>{read}</strong> <span>{sum ? `${Math.max(1, Math.round(sum))}번 타고 있었음 · ${text}` : text}</span>
      </p>
      <svg className="flow-svg flow-scrub" viewBox={`0 0 ${W} ${H + 20}`} {...handlers} aria-label="시간대별로 타고 있던 횟수. 좌우 방향키로 시각을 옮깁니다" aria-valuetext={`${read}, ${text}`}>
        {areas.map((a) => (
          <path key={a.s} d={a.d} fill={SEAT[a.s].color} stroke="var(--bg)" strokeWidth="1.5" />
        ))}
        <line x1="0" x2={W} y1={H} y2={H} stroke="var(--border)" />
        <line x1={x(index)} x2={x(index)} y1="0" y2={H} stroke="var(--text)" strokeWidth="1.5" />
        {ticks.map((t) => (
          <text key={t.i} x={(t.i / points.length) * W} y={H + 15} textAnchor={t.i === 0 ? 'start' : 'middle'}>
            {t.h}시
          </text>
        ))}
      </svg>
      <Key items={seats.map((s) => [SEAT[s].label, SEAT[s].color])} />
      <p className="hint">승·하차 시각을 아는 {flow.n}번을 겹쳐 그렸습니다. 높을수록 그 시각에 자주 타고 있었습니다.</p>
    </>
  )
}

/** 위에서 아래로 갈라지고 합쳐지는 띠 그림. 띠를 누르면 그 갈래의 횟수를 읽어 준다 */
function Branches({ graph, colorOf, nameOf, label }: { graph: FlowGraph; colorOf: (l: FlowLink) => string; nameOf?: (l: FlowLink) => string | null; label: string }) {
  const { nodes, links, height } = useMemo(() => layoutFlow(graph, W), [graph])
  const [picked, setPicked] = useState<number | null>(null)
  const nodeName = new Map(graph.nodes.map((n) => [n.id, n]))
  const active = picked !== null && picked < links.length ? picked : links.reduce((b, l, i) => (l.value > links[b].value ? i : b), 0)
  const describe = (l: FlowLink) => {
    const from = nodeName.get(l.from)!
    return { route: `${from.label} → ${nodeName.get(l.to)!.label}`, count: `${l.value}번 (${Math.round((l.value / from.value) * 100)}%)`, name: nameOf?.(l) ?? null }
  }
  const cur = describe(links[active])
  return (
    <>
      <p className="flow-read" role="status">
        <strong>{cur.route}</strong> <span>{[cur.name, cur.count].filter(Boolean).join(' · ')}</span>
      </p>
      <svg className="flow-svg" viewBox={`0 0 ${W} ${height}`} role="group" aria-label={label}>
        {links.map((l, i) => {
          const mid = (l.y0 + l.y1) / 2
          const d = describe(l)
          return (
            <path
              key={i}
              className={`flow-link ${i === active ? 'is-on' : ''}`}
              d={`M${l.x0} ${l.y0}C${l.x0} ${mid} ${l.x1} ${mid} ${l.x1} ${l.y1}H${l.x1 + l.w}C${l.x1 + l.w} ${mid} ${l.x0 + l.w} ${mid} ${l.x0 + l.w} ${l.y0}Z`}
              fill={colorOf(l)}
              role="button"
              tabIndex={0}
              aria-pressed={i === active}
              aria-label={[d.route, d.name, d.count].filter(Boolean).join(', ')}
              onClick={() => setPicked(i)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setPicked(i)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                setPicked(i)
              }}
            />
          )
        })}
        {nodes.map((n) => {
          // 글자는 온전히 들어갈 때만 쓴다 (한글 한 자를 13 으로 넉넉히 센다)
          const full = `${n.label} ${n.value}`
          const room = (s: string) => [...s].reduce((a, c) => a + (c.charCodeAt(0) > 0x2000 ? 13 : 8), 12) <= n.w
          const t = room(full) ? full : room(n.label) ? n.label : ''
          return (
            <g key={n.id} pointerEvents="none">
              <rect x={n.x} y={n.y} width={Math.max(2, n.w)} height="30" rx="6" fill="var(--strong)" />
              {t && <text className="flow-node" x={n.x + n.w / 2} y={n.y + 20} textAnchor="middle">{t}</text>}
            </g>
          )
        })}
      </svg>
      <details className="flow-table">
        <summary>숫자로 보기</summary>
        <ul className="plain small">
          {links.map((l, i) => {
            const d = describe(l)
            return <li key={i}>{[d.route, d.name, d.count].filter(Boolean).join(' · ')}</li>
          })}
        </ul>
      </details>
    </>
  )
}

/** 달마다의 착석률. 기록이 없는 달은 선을 잇지 않는다 */
function MonthChart({ months }: { months: MonthPoint[] }) {
  const H = 130
  const x = (i: number) => 14 + (i / Math.max(1, months.length - 1)) * (W - 56)
  const y = (pct: number) => 6 + (1 - pct / 100) * (H - 12)
  const { index, handlers } = useScrub(months.length, months.length - 1, (px) => Math.round(((px - 14) / (W - 56)) * (months.length - 1)))
  const cur = months[index]
  const series = [
    { key: 'ever' as const, label: '한 번이라도 앉음', color: 'var(--flow-sit)' },
    { key: 'immediate' as const, label: '바로 앉음', color: 'var(--accent)' },
  ]
  const value = (p: MonthPoint, k: 'ever' | 'immediate') => (p[k].pct === null ? '기록 없음' : `${Math.round(p[k].pct!)}% (${p[k].num}/${p[k].den})`)
  const month = (m: string) => `${m.slice(2, 4)}년 ${Number(m.slice(5))}월`
  const every = Math.ceil(months.length / 6)
  const text = series.map((s) => `${s.label} ${value(cur, s.key)}`).join(' · ')
  return (
    <>
      <p className="flow-read" aria-hidden="true">
        <strong>{month(cur.month)}</strong> <span>{text}</span>
      </p>
      <svg className="flow-svg flow-scrub" viewBox={`0 0 ${W} ${H + 20}`} {...handlers} aria-label="달마다의 착석률. 좌우 방향키로 달을 옮깁니다" aria-valuetext={`${month(cur.month)}, ${text}`}>
        {[0, 50, 100].map((p) => (
          <g key={p}>
            <line x1="0" x2={W - 34} y1={y(p)} y2={y(p)} stroke="var(--border)" />
            <text x={W} y={y(p) + 4} textAnchor="end">{p}%</text>
          </g>
        ))}
        <line x1={x(index)} x2={x(index)} y1="0" y2={H} stroke="var(--muted)" />
        {series.map((s) => (
          <g key={s.key}>
            <path d={months.map((p, i) => (p[s.key].pct === null ? '' : `${i === 0 || months[i - 1][s.key].pct === null ? 'M' : 'L'}${x(i)} ${y(p[s.key].pct!)}`)).join('')} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            {months.map((p, i) => p[s.key].pct !== null && <circle key={p.month} cx={x(i)} cy={y(p[s.key].pct!)} r={i === index ? 5.5 : 4} fill={p[s.key].den < MIN_SAMPLE ? 'var(--bg)' : s.color} stroke={p[s.key].den < MIN_SAMPLE ? s.color : 'var(--bg)'} strokeWidth="2" />)}
          </g>
        ))}
        {months.map((p, i) => i % every === 0 && <text key={p.month} x={x(i)} y={H + 15} textAnchor="middle">{Number(p.month.slice(5))}월</text>)}
      </svg>
      <Key items={series.map((s) => [s.label, s.color])} />
      <p className="hint">속이 빈 점은 판정 가능한 기록이 {MIN_SAMPLE}번보다 적은 달입니다.</p>
    </>
  )
}

export function FlowView({ rows, events }: { rows: RideRow[]; events: SeatEvent[] }) {
  const [startKey, setStart] = useState<string | null>(null)
  const day = useMemo(() => dayFlow(rows, events), [rows, events])
  const seat = useMemo(() => seatFlow(rows), [rows])
  const months = useMemo(() => monthFlow(rows), [rows])
  const trips = useMemo(() => journeys(rows.map((r) => r.trip)), [rows])
  const starts = useMemo(() => journeyStarts(trips), [trips])
  const start = starts.find((s) => s.key === startKey) ?? starts[0]
  const route = useMemo(() => (start ? routeFlow(trips, start.key) : null), [trips, start])
  if (rows.length === 0) return <Empty>이 기간에 탑승 기록이 없습니다.</Empty>
  const seatColor = (l: FlowLink) => (l.to.endsWith('seated') ? 'var(--flow-sit)' : 'var(--flow-stand)')
  const lines = [...new Map((route?.links ?? []).map((l) => [`${l.mode}|${l.line}`, l])).values()].filter((l) => l.line)
  return (
    <div className="flows">
      <Section title="하루의 흐름">
        {day.points.length ? <DayFlowChart flow={day} /> : <Empty>승·하차 시각이 모두 있는 기록이 쌓이면 보여 드려요.</Empty>}
      </Section>
      <Section title="길의 흐름">
        {route && start ? (
          <>
            {starts.length > 1 && (
              <div className="chips filter" role="group" aria-label="출발한 역">
                {starts.slice(0, 4).map((s) => (
                  <Chip key={s.key} value={s.key} selected={s.key === start.key} onSelect={setStart} small>
                    {s.name}에서
                  </Chip>
                ))}
              </div>
            )}
            <Branches key={start.key} graph={route} colorOf={(l) => lineInk(lineColor(l.line, l.mode))} nameOf={(l) => l.line} label={`${start.name}에서 시작한 이동이 이어진 길`} />
            {lines.length > 0 && <div className="flow-lines">{lines.map((l) => <LineBadge key={`${l.mode}|${l.line}`} line={l.line} mode={l.mode} />)}</div>}
            <p className="hint">{start.name}에서 시작한 이동 {route.n}번. 같은 역에서 40분 안에 갈아타면 한 이동으로 이었습니다.</p>
          </>
        ) : (
          <Empty>승·하차역이 모두 있는 기록이 쌓이면 보여 드려요.</Empty>
        )}
      </Section>
      <Section title="좌석의 흐름">
        {seat.n ? (
          <>
            <Branches graph={seat} colorOf={seatColor} label="탈 때와 내릴 때의 좌석" />
            <p className="hint">위는 탈 때, 아래는 내릴 때입니다. 둘 다 아는 {seat.n}번 기준.</p>
          </>
        ) : (
          <Empty>좌석 상태가 기록된 탑승이 쌓이면 보여 드려요.</Empty>
        )}
      </Section>
      {months.length > 1 && (
        <Section title="달마다의 흐름">
          <MonthChart months={months} />
        </Section>
      )}
    </div>
  )
}
