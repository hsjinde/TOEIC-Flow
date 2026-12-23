// 公開、免登入的每日進度，給主人的 iPhone 小工具讀。
// 只回 PUBLIC_PROGRESS_USER_ID 那一位使用者的彙總數字；不接受網址參數指定使用者，
// 也絕不回傳任何能辨識使用者或題目的欄位。

export const TIME_ZONE = 'Asia/Taipei'
export const WINDOW_DAYS = 7

// 台灣沒有日光節約時間，固定 +8。
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const SUCCESS_CACHE = 'public, max-age=300'
const ERROR_CACHE = 'no-store'
const UNAVAILABLE_MESSAGE = '服務暫時無法使用'

// created_at / updated_at 只由 CURRENT_TIMESTAMP 寫入，格式是 UTC 的 'YYYY-MM-DD HH:MM:SS'。
// date(..., '+8 hours') 換成台灣日期再分組；範圍條件直接比欄位本身（不包函式）才吃得到
// idx_answer_history_user_created，而那是文字比較，所以邊界字串必須是同一個格式。
export const ANSWER_SQL = `SELECT date(created_at, '+8 hours') AS day,
       COUNT(*) AS answered,
       SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) AS correct
  FROM user_answer_history
 WHERE user_id = ? AND created_at >= ? AND created_at < ?
 GROUP BY day`

// user_vocab_mastery 每個字只有一列，updated_at 會被每次複習覆寫，所以這裡的數字是
// 「最後一次更新落在那天」的單字數：週一、週二都複習過的字只算在週二。
export const VOCAB_SQL = `SELECT date(updated_at, '+8 hours') AS day,
       COUNT(*) AS vocab
  FROM user_vocab_mastery
 WHERE user_id = ? AND updated_at >= ? AND updated_at < ?
 GROUP BY day`

export interface ProgressDay {
  date: string
  answered: number
  correct: number
  vocab: number
}

export interface ProgressWindow {
  /** 最近 7 天的台灣日期，由舊到新，含今天。 */
  dates: string[]
  /** 最舊那天台灣 00:00 的 UTC 時間，DB 格式。 */
  startUtc: string
  /** 明天台灣 00:00 的 UTC 時間，DB 格式（不含）。 */
  endUtc: string
}

function toDbTimestamp(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ')
}

export function getProgressWindow(nowMs: number): ProgressWindow {
  // 把時間軸平移 +8 小時後，台灣午夜就是平移後的 UTC 午夜。
  const todayShifted = Math.floor((nowMs + TAIPEI_OFFSET_MS) / DAY_MS) * DAY_MS
  const oldestShifted = todayShifted - (WINDOW_DAYS - 1) * DAY_MS
  const dates = Array.from({ length: WINDOW_DAYS }, (_, i) =>
    new Date(oldestShifted + i * DAY_MS).toISOString().slice(0, 10)
  )
  return {
    dates,
    startUtc: toDbTimestamp(oldestShifted - TAIPEI_OFFSET_MS),
    endUtc: toDbTimestamp(todayShifted + DAY_MS - TAIPEI_OFFSET_MS),
  }
}

function json(body: unknown, status: number, cacheControl: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      ...extra,
      // 擋掉瀏覽器把 JSON 猜成其他型別來執行；放在 extra 之後，呼叫端蓋不掉。
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

function unavailable(): Response {
  return json({ error: UNAVAILABLE_MESSAGE }, 503, ERROR_CACHE)
}

function toCount(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

export async function onRequest(context: any): Promise<Response> {
  if (context.request.method !== 'GET') {
    return json({ error: '只允許 GET' }, 405, ERROR_CACHE, { Allow: 'GET' })
  }

  const rawUserId = context.env?.PUBLIC_PROGRESS_USER_ID
  const userId = typeof rawUserId === 'string' ? rawUserId.trim() : ''
  if (!userId) return unavailable()

  const db = context.env.toeic_db || context.env.DB
  if (!db) return unavailable()

  try {
    // 設錯 ID 時寧可 503，也不要默默回 7 天全 0 讓人以為沒練習。只讀 id。
    const user = await db.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first()
    if (!user) return unavailable()

    const now = Date.now()
    const { dates, startUtc, endUtc } = getProgressWindow(now)
    const [answerRows, vocabRows] = await Promise.all([
      db.prepare(ANSWER_SQL).bind(userId, startUtc, endUtc).all(),
      db.prepare(VOCAB_SQL).bind(userId, startUtc, endUtc).all(),
    ])

    const answers = new Map<string, { answered: number; correct: number }>()
    for (const row of answerRows.results ?? []) {
      answers.set(String(row.day), { answered: toCount(row.answered), correct: toCount(row.correct) })
    }
    const vocab = new Map<string, number>()
    for (const row of vocabRows.results ?? []) {
      vocab.set(String(row.day), toCount(row.vocab))
    }

    const days: ProgressDay[] = dates.map((date) => ({
      date,
      answered: answers.get(date)?.answered ?? 0,
      correct: answers.get(date)?.correct ?? 0,
      vocab: vocab.get(date) ?? 0,
    }))

    return json({ updatedAt: new Date(now).toISOString(), timeZone: TIME_ZONE, days }, 200, SUCCESS_CACHE)
  } catch {
    return json({ error: '讀取進度失敗' }, 500, ERROR_CACHE)
  }
}
