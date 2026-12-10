import type { VocabItem } from '../../scripts/build-content/types'

/**
 * 單字的多益出題頻率分級。1 = 高頻必考、2 = 常考、3 = 進階（冷僻字、口語句、
 * 以及筆記裡其實是文法句型的條目，如 `complete → completed`、`being p.p.`）。
 *
 * 分級寫在手寫側車檔 `data/vocab-frequency.json`，**以單字本身為 key，不是 vocab id**：
 * 頻率是字的屬性，同一個字散在好幾章（submit、remain、consist of…）只需要標一次，
 * 筆記改名也不會讓分級脫鉤。一致性（字重複分級、對不到單字、漏分級）由
 * build:content 的 checkVocabFrequency 吵出來。
 *
 * 這個模組刻意不 import JSON：build 腳本也要用 normalizeVocabWord，純函式放這裡
 * 兩邊共用，抽字邏輯也才測得到。
 */
export type VocabTier = 1 | 2 | 3

export interface VocabFrequencyTable {
  core: string[]
  common: string[]
  advanced: string[]
}

/** 新加進筆記、還沒分級的字當「常考」——不能讓它沉到最後，也不該冒充高頻。 */
export const UNRANKED_TIER: VocabTier = 2

export function normalizeVocabWord(word: string): string {
  return word.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function buildTierIndex(table: VocabFrequencyTable): Map<string, VocabTier> {
  const index = new Map<string, VocabTier>()
  const lists: [string[], VocabTier][] = [
    [table.core, 1],
    [table.common, 2],
    [table.advanced, 3],
  ]
  for (const [words, tier] of lists) {
    for (const w of words) {
      const key = normalizeVocabWord(w)
      if (!index.has(key)) index.set(key, tier)
    }
  }
  return index
}

export interface PickVocabOptions {
  count: number
  tierOf: (item: VocabItem) => VocabTier
  /** 一定要先出的字（常錯／到期），依給定順序取，最多 priorityLimit 個。 */
  priorityIds?: string[]
  priorityLimit?: number
  /** 已熟、還沒到期的字。只在其餘字全部用完時才拿來補位。 */
  masteredIds?: Set<string>
  random?: () => number
}

function shuffle<T>(arr: T[], random: () => number): T[] {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/**
 * 一回合要練的字。順序：
 *   1. 該複習的字（priorityIds）——間隔重複排到了就要出，不看頻率；
 *   2. 還沒熟的字，高頻 → 常考 → 進階，同一級內隨機；
 *   3. 全部都熟了才從已熟的字補（同樣高頻優先）。
 * 同一個字在不同章節各有一筆，一回合只出一次。
 */
export function pickVocab(items: VocabItem[], opts: PickVocabOptions): VocabItem[] {
  const random = opts.random ?? Math.random
  const mastered = opts.masteredIds ?? new Set<string>()
  const byId = new Map(items.map((v) => [v.id, v]))

  const picked: VocabItem[] = []
  const usedIds = new Set<string>()
  const usedWords = new Set<string>()
  const take = (v: VocabItem): boolean => {
    if (picked.length >= opts.count) return false
    const word = normalizeVocabWord(v.word)
    if (usedIds.has(v.id) || usedWords.has(word)) return false
    picked.push(v)
    usedIds.add(v.id)
    usedWords.add(word)
    return true
  }

  const priorityLimit = Math.min(opts.priorityLimit ?? opts.count, opts.count)
  let priorityTaken = 0
  for (const id of opts.priorityIds ?? []) {
    if (priorityTaken >= priorityLimit) break
    const v = byId.get(id)
    if (v && take(v)) priorityTaken += 1
  }

  const byTier = (pool: VocabItem[]): VocabItem[] =>
    ([1, 2, 3] as const).flatMap((tier) => shuffle(pool.filter((v) => opts.tierOf(v) === tier), random))

  for (const v of byTier(items.filter((v) => !mastered.has(v.id)))) take(v)
  for (const v of byTier(items.filter((v) => mastered.has(v.id)))) take(v)

  return picked
}
