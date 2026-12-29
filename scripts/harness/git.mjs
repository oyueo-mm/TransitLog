// 하네스가 쓰는 읽기 위주의 git 도우미
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const git = (args, env) =>
  execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...env },
  }).trim()

export const lines = (s) => s.split('\n').filter(Boolean)

/** main 에서 갈라진 뒤 바뀐 파일(커밋 전 변경·새 파일 포함) */
export function changedFiles() {
  const base = git(['merge-base', 'origin/main', 'HEAD'])
  return [...new Set([...lines(git(['diff', '--name-only', '--no-renames', base])), ...lines(git(['ls-files', '--others', '--exclude-standard']))])]
}

/** 지금 작업 트리 내용의 tree 해시. 임시 인덱스를 써서 실제 스테이징은 건드리지 않는다. */
export function worktreeHash() {
  const dir = mkdtempSync(join(tmpdir(), 'harness-'))
  try {
    const index = join(dir, 'index')
    const real = git(['rev-parse', '--git-path', 'index'])
    if (existsSync(real)) copyFileSync(real, index)
    git(['add', '-A'], { GIT_INDEX_FILE: index })
    return git(['write-tree'], { GIT_INDEX_FILE: index })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
