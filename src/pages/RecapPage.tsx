import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadBlob, shareFile } from '../db/backup'
import { buildRecap, hoursText, termsIn, termWeeks, type Recap, type Sum, type Term } from '../domain/recap'
import { rideRows } from '../domain/stats'
import { formatDuration, weekdayKo } from '../domain/time'
import { Chip, Empty, Section } from '../ui/common'
import { toast, useAllDays, useAllEvents, useAllTrips } from '../ui/hooks'
import { recapImage } from '../ui/recapImage'
import { GroupTable } from '../ui/statBits'
import { format12 } from '../ui/TimeInput'

const shortDate = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일(${weekdayKo(d)})`
const avgText = (s: Sum) => (s.n ? formatDuration(Math.round(s.sum / s.n)) : null)
const level = (n: number) => (n === 0 ? '' : n <= 2 ? 'l1' : n <= 4 ? 'l2' : 'l3')

/** 한 학기를 주 단위 열로 늘어놓은 히트맵. 자세한 날짜는 캘린더에서 보므로 칸은 누르는 대상이 아니다 */
function TermHeat({ term, perDay }: { term: Term; perDay: Map<string, number> }) {
  const weeks = termWeeks(term)
  const days = [...perDay].filter(([d]) => d >= term.from && d <= term.to)
  const months = weeks.map((w, i) => {
    const first = w.find((d) => d?.endsWith('-01'))
    return first ? { col: i + 1, label: `${Number(first.slice(5, 7))}월` } : null
  })
  const rides = days.reduce((a, [, n]) => a + n, 0)
  return (
    <figure className="heat">
      <figcaption>
        <strong>{term.label}</strong>
        <span className="muted">
          {days.length}일 · {rides}번
        </span>
      </figcaption>
      <div className="heat-grid" role="img" aria-label={`${term.label} 날짜별 탑승 횟수: ${days.length}일 동안 ${rides}번`}>
        {weeks.flat().map((d, i) => {
          if (!d) return <i key={i} className="off" />
          const n = perDay.get(d) ?? 0
          return <i key={d} className={level(n)} title={`${shortDate(d)} ${n}번`} />
        })}
      </div>
      <div className="heat-months" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
        {months.map((m) => m && <span key={m.col} style={{ gridColumn: `${m.col} / span 3`, gridRow: 1 }}>{m.label}</span>)}
      </div>
    </figure>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function RecapBody({ r, title, terms }: { r: Recap; title: string; terms: Term[] }) {
  const [busy, setBusy] = useState(false)
  const split = r.standing.sum + r.seated.sum
  const standPct = split ? Math.round((r.standing.sum / split) * 100) : 0

  const share = async () => {
    setBusy(true)
    try {
      const blob = await recapImage(r, title)
      if (!blob) return toast('이미지를 만들지 못했습니다')
      const name = 'transitlog-recap.png'
      if (!(await shareFile(new File([blob], name, { type: 'image/png' })))) {
        downloadBlob(name, blob)
        toast('이미지를 저장했습니다')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="recap-hero">
        <p>지하철·버스에서 보낸 시간</p>
        <p className="num">{hoursText(r.rideMinutes.sum)}</p>
        <p>
          {r.rideMinutes.sum >= 1440 && `꼬박 ${(r.rideMinutes.sum / 1440).toFixed(1)}일 · `}
          {r.days}일 동안 {r.rides.toLocaleString('ko-KR')}번 탑승
        </p>
      </div>
      {r.rideMinutes.n < r.rides && <p className="hint">시간을 아는 탑승 {r.rideMinutes.n}번만 더했습니다. 나머지 {r.rides - r.rideMinutes.n}번은 추정하지 않았습니다.</p>}

      {split > 0 && (
        <Section title="서서 간 시간, 앉아서 간 시간">
          <div className="recap-split" aria-hidden="true">
            <span style={{ flexGrow: r.standing.sum }} />
            <span style={{ flexGrow: r.seated.sum }} />
          </div>
          <div className="row-between">
            <span>
              서서 <strong>{hoursText(r.standing.sum)}</strong> <span className="muted">({standPct}%)</span>
            </span>
            <span>
              앉아서 <strong>{hoursText(r.seated.sum)}</strong> <span className="muted">({100 - standPct}%)</span>
            </span>
          </div>
          <p className="hint">승·하차와 좌석 변화 시각이 모두 있는 {r.standing.n}번 기준</p>
        </Section>
      )}

      <Section title="기록들">
        <dl className="recap-facts">
          {r.topLine && <Fact label="가장 많이 탄 노선">{r.topLine.name} <span className="muted">{r.topLine.count}번</span></Fact>}
          {r.topRoute && <Fact label="가장 많이 오간 구간">{r.topRoute.name} <span className="muted">{r.topRoute.count}번</span></Fact>}
          {r.topStation && <Fact label="가장 많이 지난 승·하차역">{r.topStation.name} <span className="muted">{r.topStation.count}번</span></Fact>}
          {avgText(r.toSchool) && <Fact label="집 → 학교 평균">{avgText(r.toSchool)} <span className="muted">({r.toSchool.n}일)</span></Fact>}
          {avgText(r.fromSchool) && <Fact label="학교 → 집 평균">{avgText(r.fromSchool)} <span className="muted">({r.fromSchool.n}일)</span></Fact>}
          {r.earliestDepart && <Fact label="가장 일찍 나선 날">{shortDate(r.earliestDepart.date)} <span className="muted">{format12(r.earliestDepart.time)}</span></Fact>}
          {r.latestHome && <Fact label="가장 늦게 들어온 날">{shortDate(r.latestHome.date)} <span className="muted">{format12(r.latestHome.time)}</span></Fact>}
          {r.longestDay && <Fact label="가장 오래 탄 날">{shortDate(r.longestDay.date)} <span className="muted">{formatDuration(r.longestDay.minutes)}</span></Fact>}
          {r.longestStand && <Fact label="한 번에 가장 오래 서 있던 탑승">{formatDuration(r.longestStand.minutes)} <span className="muted">{shortDate(r.longestStand.date)}</span></Fact>}
          {r.delay.n > 0 && <Fact label="지연으로 더 걸린 시간">{formatDuration(r.delay.sum)} <span className="muted">({r.delay.n}번)</span></Fact>}
        </dl>
      </Section>

      <Section title="날짜별 탑승">
        {terms.map((t) => (
          <TermHeat key={t.key} term={t} perDay={r.perDay} />
        ))}
        <div className="heat heat-key" aria-hidden="true">
          0번 <i /> <i className="l1" /> 1~2 <i className="l2" /> 3~4 <i className="l3" /> 5번 이상
        </div>
      </Section>

      <Section title="월별 변화">
        <GroupTable groups={r.months.map((m) => ({ key: `${m.month.slice(0, 4)}년 ${Number(m.month.slice(5))}월`, count: m.rides, seat: m.seat }))} limit={12} />
      </Section>

      <button type="button" className="btn-primary big recap-share" onClick={() => void share()} disabled={busy}>
        결산 이미지 저장·공유
      </button>
      <p className="hint">이미지에는 합계만 들어갑니다. 역·노선 이름과 날짜별 동선은 넣지 않습니다.</p>
    </>
  )
}

export function RecapPage() {
  const trips = useAllTrips()
  const events = useAllEvents()
  const days = useAllDays()
  const [termKey, setTermKey] = useState('all')
  const rows = useMemo(() => rideRows(trips ?? [], events ?? []).filter((r) => !r.trip.ongoing), [trips, events])
  const terms = useMemo(() => termsIn(rows.map((r) => r.trip.date)), [rows])
  const term = terms.find((t) => t.key === termKey)
  const recap = useMemo(() => buildRecap(rows, days ?? [], term?.from, term?.to), [rows, days, term])

  if (!trips || !events || !days) return <div className="page"><p className="muted">불러오는 중…</p></div>
  return (
    <div className="page">
      <header className="page-head">
        <h1>통학 결산</h1>
        {recap.firstDate && (
          <div className="muted">
            {recap.firstDate} ~ {recap.lastDate}
          </div>
        )}
      </header>
      {recap.rides === 0 ? (
        <Empty>
          아직 결산할 탑승 기록이 없습니다.
          <Link className="btn-primary empty-cta" to="/quick">
            탑승 기록하기
          </Link>
        </Empty>
      ) : (
        <>
          {terms.length > 1 && (
            <div className="chips filter" role="group" aria-label="결산 기간">
              <Chip value="all" selected={!term} onSelect={setTermKey} small>
                전체
              </Chip>
              {terms.map((t) => (
                <Chip key={t.key} value={t.key} selected={term?.key === t.key} onSelect={setTermKey} small>
                  {t.label}
                </Chip>
              ))}
            </div>
          )}
          <RecapBody r={recap} title={term?.label ?? `${recap.firstDate!.slice(0, 7).replace('-', '.')} – ${recap.lastDate!.slice(0, 7).replace('-', '.')}`} terms={term ? [term] : terms} />
        </>
      )}
    </div>
  )
}
