import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { onRequestPost as userActionHandler } from '../functions/api/user/action'
import { signJwt } from '../src/lib/crypto'
import { createSqliteD1 } from './support/sqliteD1'

const SECRET = 'test-secret-key-12345'
const USER_ID = 'u_1'
const VOCAB_ID = 'grammar/01_x/01_y#v-information'
const QUESTION_ID = 'grammar/01_x/01_y#q1'

function setup() {
  const { db, sqlite } = createSqliteD1()
  sqlite
    .prepare('INSERT INTO users (id, email, password_hash, salt, nickname) VALUES (?, ?, ?, ?, ?)')
    .run(USER_ID, 'u@example.com', 'hash', 'salt', '測試')
  const ids = (table: string) =>
    sqlite.prepare(`SELECT question_id FROM ${table}`).all().map((r) => r.question_id)
  return { db, sqlite, ids }
}

async function answerWrong(db: unknown, questionId: string, categoryId: string, source: string) {
  const token = await signJwt({ userId: USER_ID }, SECRET)
  const res = await userActionHandler({
    request: new Request('http://localhost/api/user/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: `toeic_session=${token}` },
      body: JSON.stringify({
        action: 'record_answer',
        payload: { questionId, categoryId, isCorrect: false, source },
      }),
    }),
    env: { toeic_db: db, JWT_SECRET: SECRET },
  })
  expect(res.status).toBe(200)
}

describe('單字答錯不進錯題本', () => {
  it('單字只記作答歷程，文法題照常入本', async () => {
    const { db, ids } = setup()
    await answerWrong(db, VOCAB_ID, 'vocab', 'vocab')
    await answerWrong(db, QUESTION_ID, '01_x', 'grammar')

    expect(ids('user_answer_history').sort()).toEqual([QUESTION_ID, VOCAB_ID].sort())
    expect(ids('user_wrong_questions')).toEqual([QUESTION_ID])
  })

  it('0007 清掉既有的單字錯題，不動真正的題目', () => {
    const { sqlite, ids } = setup()
    const insert = sqlite.prepare(
      'INSERT INTO user_wrong_questions (user_id, question_id, category_id) VALUES (?, ?, ?)'
    )
    insert.run(USER_ID, VOCAB_ID, 'vocab')
    insert.run(USER_ID, QUESTION_ID, '01_x')

    sqlite.exec(
      readFileSync(
        new URL('../migrations/0007_remove_vocab_wrong_questions.sql', import.meta.url),
        'utf8'
      )
    )
    expect(ids('user_wrong_questions')).toEqual([QUESTION_ID])
  })
})
