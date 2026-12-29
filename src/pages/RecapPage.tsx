import { Armchair, CalendarCheck, Clock, Dumbbell, Footprints, Hourglass, Lock, MapPinned, Moon, Scale, Sprout, Sunrise, Target, TrainFront, type LucideIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadBlob, shareFile } from '../db/backup'
import { buildRecap, hoursText, termsIn, termWeeks, type Recap, type Term } from '../domain/recap'
import { rideRows } from '../domain/stats'
import { badges, commuterType, matches, movies, naps, type TypeKey } from '../domain/recapStory'
import { formatDuration, weekdayKo } from '../domain/time'
import { Chip, Empty, Section } from '../ui/common'
import { toast, useAllDays, useAllEvents, useAllTrips } from '../ui/hooks'
import { recapImage } from '../ui/recapImage'
import { format12 } from '../ui/TimeInput'

const shortDate = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일(${weekdayKo(d)})`
const TYPE_ICON: Record<TypeKey, LucideIcon> = { opener: Armchair, hunter: Target, steel: Dumbbell, even: Scale, rookie: Sprout }
const BADGE_ICON: Record<string, LucideIcon> = { rides: TrainFront, fullday: Clock, streak: CalendarCheck, dawn: Sunrise, night: Moon, stand: Footprints, explorer: MapPinned, delay: Hourglass }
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
  const type = commuterType(r)
  const TypeIcon = TYPE_ICON[type.key]
  const all = badges(r)
  const got = all.filter((b) => b.earned)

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
        <p className="recap-type">
          <TypeIcon size={34} strokeWidth={1.8} aria-hidden="true" />
          <span>
            <span className="small">나의 통학 유형</span>
            <strong>{type.name}</strong>
          </span>
        </p>
        <p>{type.line}</p>
        <p className="small recap-why">{type.why}</p>
        <hr />
        <p>지하철·버스에서 보낸 시간</p>
        <p className="num">{hoursText(r.rideMinutes.sum)}</p>
        <p>
          {r.rideMinutes.sum >= 1440 && `꼬박 ${(r.rideMinutes.sum / 1440).toFixed(1)}일 · `}
          {r.days}일 동안 {r.rides.toLocaleString('ko-KR')}번 탑승
        </p>
        {movies(r.rideMinutes.sum) && <p>{movies(r.rideMinutes.sum)}이에요</p>}
      </div>
      <button type="button" className="btn-primary big recap-share" onClick={() => void share()} disabled={busy}>
        결산 이미지 저장·공유
      </button>
      <p className="hint">이미지에는 유형과 합계만 들어갑니다. 역·노선 이름과 날짜별 동선은 넣지 않습니다.</p>
      {r.rideMinutes.n < r.rides && <p className="hint">시간을 아는 탑승 {r.rideMinutes.n}번만 더했습니다. 나머지 {r.rides - r.rideMinutes.n}번은 추정하지 않았습니다.</p>}

      {split > 0 && (
        <Section title="두 다리와 의자의 대결">
          <div className="recap-split" aria-hidden="true">
            <span style={{ flexGrow: r.standing.sum }} />
            <span style={{ flexGrow: r.seated.sum }} />
          </div>
          <div className="recap-duel">
            <div>
              <span className="muted">서서</span>
              <strong>{hoursText(r.standing.sum)}</strong>
              <span className="small">{matches(r.standing.sum) ?? '아직 가뿐해요'}</span>
            </div>
            <div>
              <span className="muted">앉아서</span>
              <strong>{hoursText(r.seated.sum)}</strong>
              <span className="small">{naps(r.seated.sum) ?? '아직 엉덩이가 가벼워요'}</span>
            </div>
          </div>
        </Section>
      )}

      <Section title="모은 배지" action={<span className="muted small">{got.length} / {all.length}개</span>}>
        <ul className="recap-badges">
          {[...got, ...all.filter((b) => !b.earned)].map((b) => {
            const Icon = b.earned ? BADGE_ICON[b.key] : Lock
            return (
              <li key={b.key} className={b.earned ? 'is-earned' : ''}>
                <Icon size={24} aria-hidden="true" />
                <strong>{b.name}</strong>
                <span className="small">{b.earned ? b.detail : `도전: ${b.detail}`}</span>
              </li>
            )
          })}
        </ul>
      </Section>

      {(r.topLine || r.topRoute || r.topStation) && (
        <Section title="나의 단짝">
          <dl className="recap-facts">
            {r.topLine && <Fact label="가장 많이 탄 노선">{r.topLine.name} <span className="muted">{r.topLine.count}번</span></Fact>}
            {r.topRoute && <Fact label="눈 감고도 가는 구간">{r.topRoute.name} <span className="muted">{r.topRoute.count}번</span></Fact>}
            {r.topStation && <Fact label="발도장을 가장 많이 찍은 곳">{r.topStation.name} <span className="muted">{r.topStation.count}번</span></Fact>}
          </dl>
        </Section>
      )}

      {(r.earliestDepart || r.latestHome || r.longestDay || r.longestStand) && (
        <Section title="기억에 남을 날">
          <dl className="recap-facts">
            {r.earliestDepart && <Fact label="가장 일찍 나선 날">{shortDate(r.earliestDepart.date)} <span className="muted">{format12(r.earliestDepart.time)}</span></Fact>}
            {r.latestHome && <Fact label="가장 늦게 들어온 날">{shortDate(r.latestHome.date)} <span className="muted">{format12(r.latestHome.time)}</span></Fact>}
            {r.longestDay && <Fact label="가장 오래 탄 날">{shortDate(r.longestDay.date)} <span className="muted">{formatDuration(r.longestDay.minutes)}</span></Fact>}
            {r.longestStand && <Fact label="다리가 가장 고생한 날">{shortDate(r.longestStand.date)} <span className="muted">{formatDuration(r.longestStand.minutes)} 서서</span></Fact>}
          </dl>
        </Section>
      )}

      <Section title="통학 발자국">
        {terms.map((t) => (
          <TermHeat key={t.key} term={t} perDay={r.perDay} />
        ))}
        <div className="heat heat-key" aria-hidden="true">
          0번 <i /> <i className="l1" /> 1~2 <i className="l2" /> 3~4 <i className="l3" /> 5번 이상
        </div>
      </Section>

      <Link to="/stats" className="btn-small">언제 어디서 잘 앉았는지는 통계에서 보기</Link>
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
