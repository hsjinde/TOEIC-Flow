import { describe, it, expect, beforeEach } from 'vitest'
import { pickVocab, normalizeVocabWord, buildTierIndex, type VocabTier } from '../src/lib/vocab-frequency'
import { getDailyVocabItems, getVocabTier, getVocabItems } from '../src/lib/content'
import type { AnswerHistoryEntry } from '../src/lib/storage'
import frequencyData from '../data/vocab-frequency.json'
import type { VocabItem } from '../scripts/build-content/types'

const localStorageMock = (() => {
  let store: Record<string, string> = {}
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString()
    },
    removeItem: (key: string) => {
      delete store[key]
    },
    clear: () => {
      store = {}
    },
  }
})()

Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true })
Object.defineProperty(globalThis, 'window', { value: globalThis, writable: true })

function item(id: string, word: string): VocabItem {
  return { id, chapterId: 'c', word, pos: '', meaning: 'm', example: '', exampleZh: '' }
}

const tiers: Record<string, VocabTier> = {}
function fixture(spec: [string, string, VocabTier][]): VocabItem[] {
  return spec.map(([id, word, tier]) => {
    tiers[id] = tier
    return item(id, word)
  })
}
const tierOf = (v: VocabItem) => tiers[v.id] ?? 2

describe('pickVocab', () => {
  const items = fixture([
    ['a1', 'alpha', 3],
    ['b1', 'bravo', 2],
    ['c1', 'charlie', 1],
    ['d1', 'delta', 1],
    ['e1', 'echo', 2],
    ['f1', 'foxtrot', 3],
  ])

  it('高頻先出，進階最後', () => {
    const picked = pickVocab(items, { count: 6, tierOf })
    expect(picked.map(tierOf)).toEqual([1, 1, 2, 2, 3, 3])
  })

  it('名額不夠時進階字完全不會出現', () => {
    const picked = pickVocab(items, { count: 3, tierOf })
    expect(picked.map(tierOf)).toEqual([1, 1, 2])
  })

  it('同一個字在不同章節各有一筆時，一回合只出一次', () => {
    const dup = [...items, item('c2', '  Charlie '), item('c3', 'charlie')]
    tiers.c2 = 1
    tiers.c3 = 1
    const picked = pickVocab(dup, { count: 8, tierOf })
    const words = picked.map((v) => normalizeVocabWord(v.word))
    expect(new Set(words).size).toBe(words.length)
    expect(picked).toHaveLength(6)
  })

  it('已熟的字只在其他字都用完時才補位', () => {
    const mastered = new Set(['c1', 'd1'])
    const four = pickVocab(items, { count: 4, tierOf, masteredIds: mastered })
    expect(four.map((v) => v.id)).not.toContain('c1')
    expect(four.map((v) => v.id)).not.toContain('d1')

    const all = pickVocab(items, { count: 6, tierOf, masteredIds: mastered })
    expect(all.slice(4).map((v) => v.id).sort()).toEqual(['c1', 'd1'])
  })

  it('該複習的字排最前面、不看頻率，但受 priorityLimit 限制', () => {
    const picked = pickVocab(items, {
      count: 4,
      tierOf,
      priorityIds: ['f1', 'a1', 'b1'],
      priorityLimit: 2,
    })
    expect(picked.slice(0, 2).map((v) => v.id)).toEqual(['f1', 'a1'])
    expect(picked.slice(2).map(tierOf)).toEqual([1, 1])
  })
})

describe('data/vocab-frequency.json 與題庫一致', () => {
  const table = frequencyData as { core: string[]; common: string[]; advanced: string[] }

  it('沒有字被分進兩級', () => {
    const seen = new Map<string, string>()
    const dups: string[] = []
    for (const tier of ['core', 'common', 'advanced'] as const) {
      for (const w of table[tier]) {
        const k = normalizeVocabWord(w)
        if (seen.has(k)) dups.push(`${w}: ${seen.get(k)}/${tier}`)
        seen.set(k, tier)
      }
    }
    expect(dups).toEqual([])
  })

  it('題庫裡每個字都有分級', () => {
    const index = buildTierIndex(table)
    const unranked = getVocabItems().filter((v) => !index.has(normalizeVocabWord(v.word)))
    expect(unranked.map((v) => v.word)).toEqual([])
  })
})

describe('getDailyVocabItems', () => {
  beforeEach(() => localStorage.clear())

  it('新使用者：抽滿 10 個不重複的字，而且全是高頻字', () => {
    const list = getDailyVocabItems(10)
    expect(list).toHaveLength(10)
    expect(new Set(list.map((v) => normalizeVocabWord(v.word))).size).toBe(10)
    for (const v of list) expect(getVocabTier(v)).toBe(1)
  })

  /** 兩天各錯一次才構成「常錯」——同日去重會把同一天的錯合併成一次。 */
  function seedLeech(items: VocabItem[], lastDaysAgo: number) {
    const history: AnswerHistoryEntry[] = items.flatMap((v) =>
      [lastDaysAgo, lastDaysAgo + 1].map((daysAgo) => ({
        questionId: v.id,
        categoryId: 'vocab',
        isCorrect: false,
        timestamp: Date.now() - daysAgo * 86_400_000,
        source: 'vocab' as const,
      }))
    )
    localStorage.setItem('toeic_answer_history', JSON.stringify(history))
  }

  it('到期的常錯字會被排進來，但最多佔一半', () => {
    const weak = getVocabItems()
      .filter((v) => getVocabTier(v) === 3)
      .slice(0, 8)
    seedLeech(weak, 1)

    const list = getDailyVocabItems(10)
    const weakIds = new Set(weak.map((v) => v.id))
    expect(list.filter((v) => weakIds.has(v.id))).toHaveLength(5)
    expect(list.filter((v) => !weakIds.has(v.id)).every((v) => getVocabTier(v) === 1)).toBe(true)
  })

  it('剛練過、還沒到期的常錯字不會霸佔每日回合', () => {
    const weak = getVocabItems()
      .filter((v) => getVocabTier(v) === 3)
      .slice(0, 8)
    seedLeech(weak, 0)

    const list = getDailyVocabItems(10)
    const weakIds = new Set(weak.map((v) => v.id))
    expect(list.filter((v) => weakIds.has(v.id))).toHaveLength(0)
  })

  it('弱點模式：弱點字全部優先，不足的照頻率補', () => {
    const advanced = getVocabItems().filter((v) => getVocabTier(v) === 3)
    const ids = [advanced[0]!.id, advanced[1]!.id]
    const list = getDailyVocabItems(10, { priorityIds: ids })
    expect(list.slice(0, 2).map((v) => v.id)).toEqual(ids)
    expect(list.slice(2).every((v) => getVocabTier(v) === 1)).toBe(true)
  })
})
