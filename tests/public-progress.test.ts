import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_SQL, onRequest } from '../functions/api/public/progress'
import { createSqliteD1 } from './support/sqliteD1'

const OWNER_ID = 'u_owner_8f3a'
const OTHER_ID = 'u_other_1c2d'
const OWNER_EMAIL = 'owner@example.com'
const OWNER_NICKNAME = '測試暱稱'

// 台灣時間 2026-12-23 10:00（UTC 02:00）。7 天視窗 = 12-17 ～ 12-23（台灣）。
const NOW = new Date('2026-12-23T02:00:00Z')
const EXPECTED_DATES = [
  '2026-12-17',
  '2026-12-18',
  '2026-12-19',
  '2026-12-20',
  '2026-12-21',
  '2026-12-22',
  '2026-12-23',
]

let seq = 0
function setup() {
  const { db, sqlite } = createSqliteD1()
  const addUser = (id: string, email: string, nickname: string) =>
    sqlite
      .prepare('INSERT INTO users (id, email, password_hash, salt, nickname) VALUES (?, ?, ?, ?, ?)')
      .run(id, email, 'hash', 'salt', nickname)
  addUser(OWNER_ID, OWNER_EMAIL, OWNER_NICKNAME)
  addUser(OTHER_ID, 'other@example.com', '別人')

  /** createdAtUtc 用 DB 的 CURRENT_TIMESTAMP 格式：UTC 'YYYY-MM-DD HH:MM:SS'。 */
  const answer = (userId: string, createdAtUtc: string, isCorrect: boolean, questionId = 'grammar/ch#q1') =>
    sqlite
      .prepare(
        `INSERT INTO user_answer_history (id, user_id, question_id, category_id, is_correct, selected_key, source, created_at)
         VALUES (?, ?, ?, 'grammar', ?, 'C', 'mock', ?)`
      )
      .run(`h_${++seq}`, userId, questionId, isCorrect ? 1 : 0, createdAtUtc)
  const vocab = (userId: string, vocabId: string, updatedAtUtc: string) =>
    sqlite
      .prepare('INSERT INTO user_vocab_mastery (user_id, vocab_id, mastery_level, updated_at) VALUES (?, ?, 2, ?)')
      .run(userId, vocabId, updatedAtUtc)

  return { db, sqlite, answer, vocab }
}

async function get(env: Record<string, unknown>, url = 'https://toeic.example/api/public/progress', method = 'GET') {
  return onRequest({ request: new Request(url, { method }), env })
}

function dayOf(body: any, date: string) {
  return body.days.find((d: any) => d.date === date)
}

describe('GET /api/public/progress', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns 7 zero-filled Taipei days, oldest first, when there are no records', async () => {
    const { db } = setup()
    const res = await get({ toeic_db: db, PUBLIC_PROGRESS_USER_ID: OWNER_ID })

    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    const body = await res.json()
    expect(body.timeZone).toBe('Asia/Taipei')
    expect(body.updatedAt).toBe(NOW.toISOString())
    expect(body.days).toEqual(EXPECTED_DATES.map((date) => ({ date, answered: 0, correct: 0, vocab: 0 })))
  })

  it('splits days at Taipei midnight, not UTC midnight', async () => {
    const { db, answer, vocab } = setup()
    answer(OWNER_ID, '2026-12-21 15:59:59', true) // 台灣 12-21 23:59:59
    answer(OWNER_ID, '2026-12-21 16:00:00', false) // 台灣 12-22 00:00:00
    answer(OWNER_ID, '2026-12-21 23:30:00', true) // 台灣 12-22 07:30，UTC 仍是 12-21
    vocab(OWNER_ID, 'v1', '2026-12-21 15:59:59')
    vocab(OWNER_ID, 'v2', '2026-12-21 16:00:00')

    const body = await (await get({ toeic_db: db, PUBLIC_PROGRESS_USER_ID: OWNER_ID })).json()
    expect(dayOf(body, '2026-12-21')).toEqual({ date: '2026-12-21', answered: 1, correct: 1, vocab: 1 })
    expect(dayOf(body, '2026-12-22')).toEqual({ date: '2026-12-22', answered: 2, correct: 1, vocab: 1 })
  })

  it('includes the oldest day from Taipei 00:00 and excludes the second before it', async () => {
    const { db, answer, vocab } = setup()
    answer(OWNER_ID, '2026-12-16 15:59:59', true) // 台灣 12-16 23:59:59：視窗外
    answer(OWNER_ID, '2026-12-16 16:00:00', true) // 台灣 12-17 00:00:00：視窗內
    vocab(OWNER_ID, 'old', '2026-12-16 15:59:59')
    vocab(OWNER_ID, 'new', '2026-12-16 16:00:00')

    const body = await (await get({ toeic_db: db, PUBLIC_PROGRESS_USER_ID: OWNER_ID })).json()
    expect(body.days).toHaveLength(7)
    expect(body.days[0]).toEqual({ date: '2026-12-17', answered: 1, correct: 1, vocab: 1 })
  })

  it('computes "today" in Taipei time right around midnight', async () => {
    vi.setSystemTime(new Date('2026-12-23T15:59:59Z')) // 台灣 12-23 23:59:59
    const { db } = setup()
    let body = await (await get({ toeic_db: db, PUBLIC_PROGRESS_USER_ID: OWNER_ID })).json()
    expect(body.days.at(-1).date).toBe('2026-12-23')

    vi.setSystemTime(new Date('2026-12-23T16:00:00Z')) // 台灣 12-24 00:00:00
    body = await (await get({ toeic_db: db, PUBLIC_PROGRESS_USER_ID: OWNER_ID })).json()
    expect(body.days[0].date).toBe('2026-12-18')
    expect(body.days.at(-1).date).toBe('2026-12-24')
  })

  it('counts only the configured user and ignores a user id in the query string', async () => {
    const { db, answer, vocab } = setup()
    answer(OWNER_ID, '2026-12-23 01:00:00', true)
    answer(OTHER_ID, '2026-12-23 01:00:00', true)
    answer(OTHER_ID, '2026-12-23 01:00:00', true)
    vocab(OTHER_ID, 'v1', '2026-12-23 01:00:00')

    const env = { toeic_db: db, PUBLIC_PROGRESS_USER_ID: OWNER_ID }
    const url = `https://toeic.example/api/public/progress?userId=${OTHER_ID}&user_id=${OTHER_ID}`
    const body = await (await get(env, url)).json()
    expect(dayOf(body, '2026-12-23')).toEqual({ date: '2026-12-23', answered: 1, correct: 1, vocab: 0 })
  })

  it('never exposes user identity, question content, chosen options or the estimated score', async () => {
    const { db, sqlite, answer } = setup()
    sqlite
      .prepare('INSERT INTO user_stats (user_id, streak_days, last_practice_date, estimated_score) VALUES (?, 3, ?, 875)')
      .run(OWNER_ID, '2026-12-23')
    answer(OWNER_ID, '2026-12-23 01:00:00', false, 'grammar/01_秘密章節/01_秘密筆記#q7')

    const res = await get({ toeic_db: db, PUBLIC_PROGRESS_USER_ID: OWNER_ID })
    const text = await res.text()
    const body = JSON.parse(text)

    expect(Object.keys(body).sort()).toEqual(['days', 'timeZone', 'updatedAt'])
    for (const day of body.days) {
      expect(Object.keys(day).sort()).toEqual(['answered', 'correct', 'date', 'vocab'])
    }
    for (const secret of [OWNER_ID, OWNER_EMAIL, OWNER_NICKNAME, '秘密', '#q7', '"C"', 'mock', '875']) {
      expect(text).not.toContain(secret)
    }
  })

  it('returns 503 without touching the database when PUBLIC_PROGRESS_USER_ID is not set', async () => {
    const prepare = vi.fn()
    for (const value of [undefined, '', '   ']) {
      const res = await get({ toeic_db: { prepare }, PUBLIC_PROGRESS_USER_ID: value })
      expect(res.status).toBe(503)
      expect(res.headers.get('Cache-Control')).toBe('no-store')
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    }
    expect(prepare).not.toHaveBeenCalled()
  })

  it('returns 503 instead of an all-zero week when the configured user does not exist', async () => {
    const { db } = setup()
    const res = await get({ toeic_db: db, PUBLIC_PROGRESS_USER_ID: 'u_typo' })
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(await res.json()).not.toHaveProperty('days')
  })

  it('returns 503 when no D1 binding is configured', async () => {
    const res = await get({ PUBLIC_PROGRESS_USER_ID: OWNER_ID })
    expect(res.status).toBe(503)
  })

  it('accepts the DB binding name as a fallback for toeic_db', async () => {
    const { db } = setup()
    const res = await get({ DB: db, PUBLIC_PROGRESS_USER_ID: OWNER_ID })
    expect(res.status).toBe(200)
  })

  it('returns 500 with a generic message when the database throws', async () => {
    const failing = {
      prepare() {
        throw new Error('D1_ERROR: no such table: user_answer_history SQLITE_ERROR')
      },
    }
    const res = await get({ toeic_db: failing, PUBLIC_PROGRESS_USER_ID: OWNER_ID })
    expect(res.status).toBe(500)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    const text = await res.text()
    expect(text).not.toMatch(/D1_ERROR|SQLITE|user_answer_history/)
  })

  it.each(['POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS'])('rejects %s with 405', async (method) => {
    const prepare = vi.fn()
    const res = await get(
      { toeic_db: { prepare }, PUBLIC_PROGRESS_USER_ID: OWNER_ID },
      'https://toeic.example/api/public/progress',
      method
    )
    expect(res.status).toBe(405)
    expect(res.headers.get('Allow')).toBe('GET')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
    expect(prepare).not.toHaveBeenCalled()
  })

  it('does not send CORS headers', async () => {
    const { db } = setup()
    const res = await onRequest({
      request: new Request('https://toeic.example/api/public/progress', { headers: { Origin: 'https://evil.example' } }),
      env: { toeic_db: db, PUBLIC_PROGRESS_USER_ID: OWNER_ID },
    })
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBeNull()
  })

  it('answers the range query from the (user_id, created_at) index', () => {
    const { sqlite } = setup()
    const plan = sqlite
      .prepare(`EXPLAIN QUERY PLAN ${ANSWER_SQL}`)
      .all(OWNER_ID, '2026-12-16 16:00:00', '2026-12-23 16:00:00')
      .map((row: any) => String(row.detail))
      .join('\n')
    expect(plan).toContain('idx_answer_history_user_created')
  })
})
