export type Level = 0 | 1 | 2 | 3
export function classify(files: string[]): { level: Level; why: string[]; hits: Array<{ file: string; level: Level; why: string }> }
export function extractFailures(log: string, max?: number): string[]
export function parseTask(text: string): Partial<Record<'상태' | '브랜치' | 'PR' | '검증' | '남은 일' | '모델', string>>
export function summarizeTranscript(text: string): {
  calls: number
  input: number
  cacheWrite: number
  cacheRead: number
  output: number
  avgContext: number
  maxContext: number
  repeated: number
}
