import type { DayLog, SeatEvent, Trip } from '../src/domain/types'
export function demoBackup(endDate?: string): { data: { trips: Trip[]; seatEvents: SeatEvent[]; days: DayLog[] } }
