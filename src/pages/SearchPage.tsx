import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Empty, Section } from '../ui/common'
import { useAllEvents, useAllTrips } from '../ui/hooks'
import { SearchPanel } from '../ui/SearchPanel'

export function SearchPage() {
  const trips = useAllTrips()
  const events = useAllEvents()
  return (
    <div className="page">
      <header className="page-head row-between">
        <h1>검색·목록</h1>
        <Link className="btn-small" to="/trip/new">
          <Plus size={16} aria-hidden="true" /> 기록 추가
        </Link>
      </header>
      <Section className="flat">{trips && events ? <SearchPanel trips={trips} events={events} /> : <Empty>불러오는 중…</Empty>}</Section>
    </div>
  )
}
