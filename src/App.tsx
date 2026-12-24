import { useEffect, useLayoutEffect } from 'react'
import { ChartNoAxesColumn, House, Search, Settings, Zap, type LucideIcon } from 'lucide-react'
import { HashRouter, NavLink, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import { CalendarRedirect, DayPage } from './pages/CalendarPage'
import { ImportPage } from './pages/ImportPage'
import { QuickPage } from './pages/QuickPage'
import { RecapPage } from './pages/RecapPage'
import { SearchPage } from './pages/SearchPage'
import { SettingsPage } from './pages/SettingsPage'
import { StatsPage } from './pages/StatsPage'
import { TodayPage } from './pages/TodayPage'
import { TripEditorPage } from './pages/TripEditorPage'
import { ToastView } from './ui/common'
import { isDemo } from './demo'
import { AlightCleanup, AlightWatch } from './ui/AlightWatch'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { InstallPrompt } from './ui/InstallPrompt'
import { useUpdateReady } from './ui/appUpdate'
import { useOngoing, useToastHost } from './ui/hooks'

const NAV: Array<{ to: string; label: string; Icon: LucideIcon }> = [
  { to: '/', label: '오늘', Icon: House },
  { to: '/search', label: '검색·목록', Icon: Search },
  { to: '/quick', label: '빠른 기록', Icon: Zap },
  { to: '/stats', label: '통계', Icon: ChartNoAxesColumn },
  { to: '/settings', label: '설정·백업', Icon: Settings },
]

const TITLES: Record<string, string> = { quick: '빠른 기록', search: '검색·목록', day: '하루 기록', trip: '기록 편집', stats: '통계', recap: '통학 결산', settings: '설정·백업', import: '가져오기' }

function Shell() {
  const toastState = useToastHost()
  const updateReady = useUpdateReady()
  const ongoing = useOngoing()
  const riding = !!ongoing?.trip
  const { pathname } = useLocation()
  const navType = useNavigationType()
  // 다른 화면으로 넘어가면 맨 위부터 보여 준다 (뒤로 가기는 브라우저의 위치 복원에 맡긴다)
  useLayoutEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0)
  }, [pathname, navType])
  useEffect(() => {
    const t = TITLES[pathname.split('/')[1]]
    document.title = t ? `${t} · TransitLog` : 'TransitLog'
  }, [pathname])
  useEffect(() => {
    document.body.classList.toggle('has-toast', !!toastState?.action)
    return () => document.body.classList.remove('has-toast')
  }, [toastState])
  useEffect(() => {
    // 브라우저가 저장 공간 부족 시 데이터를 지우지 않도록 요청 (허용 여부는 브라우저가 결정)
    void navigator.storage?.persist?.().catch(() => undefined)
  }, [])
  return (
    <div className="app">
      {ongoing && (ongoing.trip ? <AlightWatch key={ongoing.trip.id} trip={ongoing.trip} /> : <AlightCleanup />)}
      <main id="main">
        {isDemo && (
          <a className="banner live demo-banner" href={import.meta.env.BASE_URL}>
            <strong>예시 기록을 둘러보는 중이에요.</strong> 마음껏 눌러 보세요. 내 기록은 여기서 시작 ›
          </a>
        )}
        {updateReady && (
          <button type="button" className="banner live update-banner" onClick={() => window.location.reload()}>
            <strong>새 버전이 준비됐어요.</strong> 입력 중인 내용을 저장한 뒤 눌러서 적용하세요 ›
          </button>
        )}
        <ErrorBoundary resetKey={pathname}>
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/quick" element={<QuickPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/calendar" element={<CalendarRedirect />} />
          <Route path="/day/:date" element={<DayPage />} />
          <Route path="/trip/new" element={<TripEditorPage />} />
          <Route path="/trip/:id" element={<TripEditorPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/recap" element={<RecapPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/import" element={<ImportPage />} />
          <Route path="*" element={<TodayPage />} />
        </Routes>
        </ErrorBoundary>
      </main>
      {pathname === '/' && <InstallPrompt />}
      <ToastView toast={toastState} />
      <nav className="bottom-nav" aria-label="주요 메뉴">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => `nav-item ${isActive ? 'is-active' : ''} ${n.to === '/quick' ? 'is-main' : ''} ${n.to === '/quick' && riding ? 'is-riding' : ''}`}>
            <span className="nav-icon" aria-hidden="true">
              <n.Icon size={22} strokeWidth={2} />
            </span>
            <span className="nav-label">{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  )
}
