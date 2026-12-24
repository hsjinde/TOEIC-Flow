import grammarData from '../../content/grammar.json'
import vocabData from '../../content/vocab.json'
import readingData from '../../content/reading.json'
import mockData from '../../content/mock-exams.json'
import chaptersData from '../../content/chapters.json'
import formulasData from '../../content/formulas.json'
// 速查卡不是 vault 解析出來的，是手寫的側車檔，所以來源在 data/ 而不是 content/。
import formulaCardsData from '../../data/formula-cards.json'
// 單字頻率分級同樣是手寫側車檔，見 vocab-frequency.ts。
import vocabFrequencyData from '../../data/vocab-frequency.json'
import type {
  Question,
  VocabItem,
  ReadingPassage,
  MockExam,
  Chapter,
  Formula,
  FormulaCard,
} from '../../scripts/build-content/types'
import { resolveStem } from './stem'

import {
  getChapterMasteryMap,
  getVocabStats,
  getWrongQuestionList,
  type WrongQuestionRecord,
} from './storage'
import {
  UNRANKED_TIER,
  buildTierIndex,
  normalizeVocabWord,
  pickVocab,
  type VocabFrequencyTable,
  type VocabTier,
} from './vocab-frequency'

const grammar = (grammarData as unknown) as Question[]
const vocab = (vocabData as unknown) as VocabItem[]
const reading = (readingData as unknown) as ReadingPassage[]
const mocks = (mockData as unknown) as MockExam[]
const chapters = (chaptersData as unknown) as Chapter[]
const formulas = (formulasData as unknown) as Formula[]
const formulaCards = (formulaCardsData as unknown) as Record<string, FormulaCard>

/**
 * 章節開頭的速查卡，沒寫的章節回 null（絕大多數章節目前都是）。
 * 形狀與 chapterId 一致性由 build:content 的 checkFormulaCards 擋。
 */
export function getFormulaCard(chapterId: string): FormulaCard | null {
  return formulaCards[chapterId] ?? null
}

/** 章節順序（chapters.json 的順序）而不是 JSON 的 key 順序，速查卡模式才不會亂跳。 */
export function getFormulaCards(): FormulaCard[] {
  return chapters.map((c) => formulaCards[c.id]).filter((card): card is FormulaCard => !!card)
}

export function getRandomFormulaCards(count: number = 10): FormulaCard[] {
  const shuffled = [...getFormulaCards()].sort(() => 0.5 - Math.random())
  return shuffled.slice(0, count)
}

export function getRandomGrammarQuestions(count: number = 5): Question[] {
  const shuffled = [...grammar].sort(() => 0.5 - Math.random())
  return shuffled.slice(0, count)
}

/**
 * 每日 5 題文法任務抽題：
 * 排程原則：到期錯題優先 → 弱章節補位 → 隨機填滿
 */
export function getDailyGrammarQuestions(count: number = 5): Question[] {
  const picked: Question[] = []
  const pickedIds = new Set<string>()

  // 1. 到期錯題優先（未畢業錯題：consecutiveCorrect < 2 且屬於文法題）
  const wrongRecords = getWrongQuestionList().filter((w) => w.consecutiveCorrect < 2)
  for (const record of wrongRecords) {
    if (picked.length >= count) break
    const q = getQuestionById(record.questionId)
    if (q && q.id.startsWith('grammar/') && !pickedIds.has(q.id)) {
      picked.push(q)
      pickedIds.add(q.id)
    }
  }

  // 2. 弱章節補位
  if (picked.length < count) {
    const masteryMap = getChapterMasteryMap()
    // 找出做過的章節，按正確率由低到高（弱章節）排序
    const weakChapters = Object.entries(masteryMap)
      .filter(([_, m]) => (m.uniqueAnsweredCount ?? 0) > 0 || (m.totalAnswered ?? 0) > 0)
      .sort((a, b) => {
        const rateA = a[1].accuracyRate ?? 0
        const rateB = b[1].accuracyRate ?? 0
        if (rateA !== rateB) return rateA - rateB
        return (b[1].totalAnswered ?? 0) - (a[1].totalAnswered ?? 0)
      })

    for (const [chapterId] of weakChapters) {
      if (picked.length >= count) break
      const chapterQuestions = getGrammarQuestionsByChapter(chapterId)
      const candidates = [...chapterQuestions]
        .filter((q) => !pickedIds.has(q.id))
        .sort(() => 0.5 - Math.random())

      for (const q of candidates) {
        if (picked.length >= count) break
        picked.push(q)
        pickedIds.add(q.id)
      }
    }
  }

  // 3. 隨機填滿
  if (picked.length < count) {
    const filler = getRandomGrammarQuestions(grammar.length)
      .filter((q) => !pickedIds.has(q.id))
      .slice(0, count - picked.length)

    for (const q of filler) {
      picked.push(q)
      pickedIds.add(q.id)
    }
  }

  return picked
}

const vocabTierIndex = buildTierIndex(vocabFrequencyData as VocabFrequencyTable)

export function getVocabTier(item: VocabItem): VocabTier {
  return vocabTierIndex.get(normalizeVocabWord(item.word)) ?? UNRANKED_TIER
}

/**
 * 單字回合抽字：該複習的字先出，其餘高頻 → 常考 → 進階，已熟的字最後才補位。
 *
 * - 預設（每日單字）：常錯與到期的字最多佔一半，另一半一定留給還沒學過的高頻字，
 *   否則複習量一大，新字就永遠排不進來。
 * - `priorityIds` 給「弱點單字複習」用：弱點字全部優先，不足的才照頻率補。
 */
export function getDailyVocabItems(
  count: number = 10,
  opts: { priorityIds?: string[] } = {}
): VocabItem[] {
  const stats = getVocabStats()
  // 「常錯」看的是累計錯誤次數，永遠不會消掉；不檢查到期的話，同一批常錯字會霸佔
  // 每一回合的前半段（連「再練一輪」都是同五個字）。每日回合只收已到期的。
  const now = Date.now()
  const priorityIds =
    opts.priorityIds ??
    stats
      .filter((s) => s.status === 'due' || (s.status === 'leech' && s.dueAt <= now))
      .map((s) => s.vocabId)
  return pickVocab(vocab, {
    count,
    tierOf: getVocabTier,
    priorityIds,
    priorityLimit: opts.priorityIds ? count : Math.ceil(count / 2),
    masteredIds: new Set(stats.filter((s) => s.status === 'mastered').map((s) => s.vocabId)),
  })
}

export function getRandomReadingPassages(count: number = 1): ReadingPassage[] {
  const shuffled = [...reading].sort(() => 0.5 - Math.random())
  return shuffled.slice(0, count)
}

export function getMockExams(): MockExam[] {
  return mocks
}

/** 模擬考時限（秒）。考試頁計時與各頁文案都從這裡算，不要另外寫死分鐘數。 */
export function getMockDurationSeconds(questionCount: number): number {
  return questionCount * 45
}

export function getMockDurationMinutes(questionCount: number): number {
  return Math.round(getMockDurationSeconds(questionCount) / 60)
}

export function getChapters(): Chapter[] {
  return chapters
}

export function getVocabItems(): VocabItem[] {
  return vocab
}

export function getFormulas(): Formula[] {
  return formulas
}

// --- Lookups ---

/**
 * Every question in the bundle, keyed by id. Wrong-answer records only persist
 * the id, so the whole bank (grammar + reading + mock) has to be searchable or
 * 錯題本 can never show a stem.
 */
const questionIndex: Map<string, Question> = (() => {
  const map = new Map<string, Question>()
  for (const q of grammar) map.set(q.id, q)
  for (const p of reading) for (const q of p.questions) map.set(q.id, q)
  for (const m of mocks) for (const s of m.sections) for (const q of s.questions) map.set(q.id, q)
  return map
})()

export function getQuestionById(id: string): Question | null {
  return questionIndex.get(id) ?? null
}

export interface WrongQuestionItem {
  record: WrongQuestionRecord
  question: Question
}

/**
 * 錯題本的內容：只含題庫裡查得到的題目，列表與各頁題數都要從這裡拿才會一致。
 * 查不到的只是不顯示、不刪紀錄——使用者開著舊版 bundle 時，新題也會查不到。
 */
export function getWrongQuestionItems(): WrongQuestionItem[] {
  return getWrongQuestionList().flatMap((record) => {
    const question = getQuestionById(record.questionId)
    return question ? [{ record, question }] : []
  })
}

/**
 * Question id → the prose it belongs to. Part 6/7 and paragraph reading keep the
 * blank in the passage, not the stem, so any screen that shows one of those
 * questions needs the passage to make it answerable — and to turn the 「題目 16」
 * placeholder stem into the sentence the blank actually sits in.
 */
const passageIndex: Map<string, { title: string; passage: string }> = (() => {
  const map = new Map<string, { title: string; passage: string }>()
  for (const p of reading) {
    if (!p.passage) continue
    for (const q of p.questions) map.set(q.id, { title: p.title, passage: p.passage })
  }
  for (const m of mocks) {
    for (const s of m.sections) {
      if (!s.passage) continue
      for (const q of s.questions) map.set(q.id, { title: s.title, passage: s.passage })
    }
  }
  return map
})()

export function getQuestionPassage(id: string): { title: string; passage: string } | null {
  return passageIndex.get(id) ?? null
}

/** 給人看的題幹。佔位題幹會換成空格所在的那一句，其餘題型原樣返回。 */
export function getQuestionStem(question: Question): string {
  return resolveStem(question.stem, question.number, passageIndex.get(question.id)?.passage)
}

/** Skips ids with no matching question — orphaned records must not crash a page. */
export function getQuestionsByIds(ids: string[]): Question[] {
  const out: Question[] = []
  for (const id of ids) {
    const q = questionIndex.get(id)
    if (q) out.push(q)
  }
  return out
}

const vocabIndex: Map<string, VocabItem> = new Map(vocab.map((v) => [v.id, v]))

export function getVocabById(id: string): VocabItem | null {
  return vocabIndex.get(id) ?? null
}

/** 保持傳入順序；查無此字就跳過——改過筆記檔名的舊紀錄不該讓頁面掛掉。 */
export function getVocabByIds(ids: string[]): VocabItem[] {
  const out: VocabItem[] = []
  for (const id of ids) {
    const v = vocabIndex.get(id)
    if (v) out.push(v)
  }
  return out
}

const chapterIndex: Map<string, Chapter> = new Map(chapters.map((c) => [c.id, c]))

export function getChapterById(id: string): Chapter | null {
  return chapterIndex.get(id) ?? null
}

export function getVocabByChapter(chapterId: string): VocabItem[] {
  return vocab.filter((v) => v.chapterId === chapterId)
}

export function getFormulasByChapter(chapterId: string): Formula[] {
  return formulas.filter((f) => f.chapterId === chapterId)
}

export function getGrammarQuestionsByChapter(chapterId: string): Question[] {
  return grammar.filter((q) => q.chapterId === chapterId)
}

export function getGrammarQuestionsByCategory(categoryId: string, count?: number): Question[] {
  const pool = grammar.filter((q) => q.categoryId === categoryId)
  if (count === undefined) return pool
  return [...pool].sort(() => 0.5 - Math.random()).slice(0, count)
}

// --- Categories ---

export interface CategoryMeta {
  id: string
  /** 去掉數字前綴的完整名稱，如 八大詞性與句型結構 */
  title: string
  /** 雷達圖與晶片用的短名，如 八大詞性 */
  shortTitle: string
  /** 檔名前綴數字，如 01 */
  prefix: string
  chapters: Chapter[]
  questionCount: number
}

/** 雷達圖軸標籤要在 375px 寬度下不換行，所以短名寫死而非截字。 */
const SHORT_TITLES: Record<string, string> = {
  '01_八大詞性與句型結構': '八大詞性',
  '02_動詞時態與語態': '動詞時態',
  '03_動狀詞_非謂語動詞': '動狀詞',
  '04_特殊動詞用法': '特殊動詞',
  '05_子句與假設語氣': '子句假設',
  '06_其他多益必考進階題型': '進階題型',
}

export function stripOrderPrefix(raw: string): string {
  return raw.replace(/^\d+[_.\s-]*/, '').replace(/_/g, ' ')
}

const categoryList: CategoryMeta[] = (() => {
  const seen = new Map<string, Chapter[]>()
  for (const c of chapters) {
    // 只收文法六大類；reading/mock 的 categoryId 不帶數字前綴。
    if (!/^\d/.test(c.categoryId)) continue
    const list = seen.get(c.categoryId)
    if (list) list.push(c)
    else seen.set(c.categoryId, [c])
  }
  return [...seen.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, chs]) => ({
      id,
      title: stripOrderPrefix(id),
      shortTitle: SHORT_TITLES[id] ?? stripOrderPrefix(id).slice(0, 4),
      prefix: id.slice(0, 2),
      chapters: [...chs].sort((a, b) => a.order - b.order),
      questionCount: grammar.filter((q) => q.categoryId === id).length,
    }))
})()

export function getCategories(): CategoryMeta[] {
  return categoryList
}

export function getCategoryMeta(categoryId: string): CategoryMeta | null {
  return categoryList.find((c) => c.id === categoryId) ?? null
}

/** 顯示用名稱；未知分類（reading/mock/single…）回傳去前綴後的原字串。 */
export function getCategoryLabel(categoryId: string): string {
  const meta = getCategoryMeta(categoryId)
  if (meta) return meta.title
  const fallback: Record<string, string> = {
    single: '單句填空',
    paragraph: '段落填空',
    article: '文章閱讀',
    mock: '模擬考',
  }
  return fallback[categoryId] ?? stripOrderPrefix(categoryId)
}

export function getCategoryShortLabel(categoryId: string): string {
  return getCategoryMeta(categoryId)?.shortTitle ?? getCategoryLabel(categoryId)
}

/**
 * 全域章號。Chapter.order 取自檔名前綴，而檔名在每個分類底下都從 01 重新起算，
 * 直接拿來顯示會出現兩個「第 1 章」。設計 07/15 用的是跨分類連號（第 9 章 · 不定詞），
 * 所以這裡照分類順序把所有章節攤平後重新編號。
 */
const chapterNumbers: Map<string, number> = (() => {
  const map = new Map<string, number>()
  let n = 0
  for (const cat of categoryList) {
    for (const ch of cat.chapters) map.set(ch.id, ++n)
  }
  return map
})()

export function getChapterNumber(chapterId: string): number | null {
  return chapterNumbers.get(chapterId) ?? null
}

/** 章節顯示名稱，如 第 9 章 · 不定詞 */
export function getChapterLabel(chapterId: string): string {
  const ch = getChapterById(chapterId)
  if (!ch) return stripOrderPrefix(chapterId.split('/').pop() ?? chapterId)
  const number = chapterNumbers.get(chapterId)
  const title = stripOrderPrefix(ch.title)
  return number ? `第 ${number} 章 · ${title}` : title
}
