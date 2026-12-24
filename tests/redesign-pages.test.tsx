// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React from 'react'
import { cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import vocabData from '../content/vocab.json'
import type { VocabItem } from '../scripts/build-content/types'
import {
  getCategories,
  getGrammarQuestionsByChapter,
  getWrongQuestionItems,
} from '../src/lib/content'
import { getWrongQuestionList, seedDemoData } from '../src/lib/storage'
import { VocabFlashcard } from '../src/components/VocabFlashcard'
import HomePage from '../src/app/page'
import PracticeHubPage from '../src/app/practice/page'
import ChaptersPage from '../src/app/chapters/page'
import StatsPage from '../src/app/stats/page'
import WrongQuestionsPage from '../src/app/wrong-questions/page'
import MockExamPage from '../src/app/practice/mock/page'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: any) =>
    React.createElement('a', { href, ...rest }, children),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const vocab = vocabData as unknown as VocabItem[]
const DAY = 86_400_000

const linkTo = (href: string) =>
  screen.getAllByRole('link').find((a) => a.getAttribute('href') === href)!

/** 兩題已畢業、一題待畢業，都取自題庫第一個有三題以上的章節。 */
function seedWrongQuestions() {
  const category = getCategories()[0]!
  const ids = category.chapters
    .flatMap((ch) => getGrammarQuestionsByChapter(ch.id))
    .slice(0, 3)
    .map((q) => q.id)
  const [gradA, gradB, pending] = ids as [string, string, string]
  const record = (questionId: string, consecutiveCorrect: number) => ({
    questionId,
    categoryId: category.id,
    failCount: 1,
    consecutiveCorrect,
    lastFailedAt: Date.now() - DAY,
  })
  const map = {
    [gradA]: record(gradA, 2),
    [gradB]: record(gradB, 2),
    [pending]: record(pending, 0),
  }
  localStorage.setItem('toeic_wrong_questions', JSON.stringify(map))
  return { category, gradA, gradB, pending, map }
}

/** 剛練完、還沒到複習時間的不熟字。 */
function seedLearningWords(count: number) {
  localStorage.setItem(
    'toeic_vocab_mastery',
    JSON.stringify(
      Object.fromEntries(
        vocab.slice(0, count).map((v) => [v.id, { level: 1, lastReviewed: Date.now() }])
      )
    )
  )
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}'))))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('翻卡自測的鍵盤操作', () => {
  const setup = () => {
    const onGrade = vi.fn()
    render(<VocabFlashcard item={vocab[0]!} onGrade={onGrade} currentLevel={0} />)
    return onGrade
  }

  it('沒有聚焦任何控制項時，Space 翻面、數字鍵自評', () => {
    const onGrade = setup()
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' })
    expect(screen.getByRole('button', { name: /記得/ })).toBeTruthy()
    fireEvent.keyDown(document.body, { key: '3' })
    expect(onGrade).toHaveBeenCalledWith(3)
  })

  it('焦點在自評鈕上時，Space 留給按鈕本身，卡片不翻回去', () => {
    setup()
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' })
    const button = screen.getByRole('button', { name: /記得/ })
    const event = createEvent.keyDown(button, { code: 'Space', key: ' ' })
    fireEvent(button, event)
    expect(event.defaultPrevented).toBe(false)
    expect(screen.getByRole('button', { name: /記得/ })).toBeTruthy()
  })

  it('按住 Space 不會讓卡片來回翻', () => {
    setup()
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' })
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ', repeat: true })
    expect(screen.getByRole('button', { name: /記得/ })).toBeTruthy()
  })
})

describe('模擬考時限', () => {
  it('練習中心寫的分鐘數與模擬考開始頁一致', () => {
    const minutes = () => document.body.textContent!.match(/限時\s*(\d+)\s*分鐘/)?.[1]
    render(<MockExamPage />)
    const onStartPage = minutes()
    cleanup()
    render(<PracticeHubPage />)
    expect(onStartPage).toBeTruthy()
    expect(minutes()).toBe(onStartPage)
  })
})

describe('章節頁篩選', () => {
  /** 第一類除了最後一章以外全部達標。 */
  const seed = () => {
    const category = getCategories()[0]!
    const achieved = category.chapters.slice(0, -1)
    localStorage.setItem(
      'toeic_chapter_achievements',
      JSON.stringify(Object.fromEntries(achieved.map((ch) => [ch.id, Date.now()])))
    )
    const rate = Math.round((achieved.length / category.chapters.length) * 100)
    return { category, rate }
  }
  const header = (title: string) => screen.getByRole('button', { name: new RegExp(title) })

  it('只看未達標時，大類完成率仍以整個大類計算', () => {
    const { category, rate } = seed()
    render(<ChaptersPage />)
    expect(header(category.title).textContent).toContain(`${rate}%`)
    fireEvent.click(screen.getByRole('button', { name: '只看未達標' }))
    expect(header(category.title).textContent).toContain(`${rate}%`)
  })

  it('篩選中大類仍可收合，且不影響篩選前的展開狀態', () => {
    const { category } = seed()
    render(<ChaptersPage />)
    const expanded = () => header(category.title).getAttribute('aria-expanded')
    expect(expanded()).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: '只看未達標' }))
    fireEvent.click(header(category.title))
    expect(expanded()).toBe('false')

    fireEvent.click(screen.getByRole('button', { name: '只看未達標' }))
    expect(expanded()).toBe('true')
  })
})

describe('錯題本隱藏已畢業', () => {
  const stored = () => Object.keys(JSON.parse(localStorage.getItem('toeic_wrong_questions')!))

  it('移出只刪畫面上看得到的勾選題目', () => {
    const { gradA, gradB, pending } = seedWrongQuestions()
    render(<WrongQuestionsPage />)
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box)
    expect(screen.getByText('已選 3 題')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '隱藏已畢業' }))
    expect(screen.getByText('已選 1 題')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '移出' }))
    expect(stored().sort()).toEqual([gradA, gradB].sort())
    expect(stored()).not.toContain(pending)
  })
})

describe('錯題本只收題庫裡有的題目', () => {
  it('單字與查無此題的紀錄不列出，各頁題數也不計入', () => {
    const { map, gradA, gradB, pending } = seedWrongQuestions()
    delete map[gradA]
    delete map[gradB]
    for (const [questionId, categoryId] of [
      [vocab[0]!.id, 'vocab'],
      ['grammar/gone/gone#q1', '01_八大詞性與句型結構'],
    ] as const) {
      map[questionId] = { ...map[pending]!, questionId, categoryId }
    }
    localStorage.setItem('toeic_wrong_questions', JSON.stringify(map))

    render(<WrongQuestionsPage />)
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    expect(document.body.textContent).toContain('1 題待畢業')
    expect(document.body.textContent).not.toContain('vocab')
    cleanup()

    for (const Page of [HomePage, PracticeHubPage]) {
      render(<Page />)
      expect(linkTo('/wrong-questions').textContent).toMatch(/(?<!\d)1 題/)
      cleanup()
    }
  })

  it('示範數據的錯題都查得到題目', () => {
    seedDemoData()
    expect(getWrongQuestionItems()).toHaveLength(getWrongQuestionList().length)
  })
})

describe('首頁與練習中心的複習入口', () => {
  it('還沒到期的字不會被說成到期', () => {
    seedLearningWords(4)
    for (const Page of [HomePage, PracticeHubPage]) {
      render(<Page />)
      const card = linkTo('/vocab-review')
      expect(card.textContent).toContain('4 個字要加強')
      expect(card.textContent).not.toMatch(/\d+ 字到期/)
      cleanup()
    }
  })

  it('錯題全部畢業後，首頁錯題本卡片不再列出分類題數', () => {
    const { map, pending } = seedWrongQuestions()
    map[pending]!.consecutiveCorrect = 2
    localStorage.setItem('toeic_wrong_questions', JSON.stringify(map))
    seedLearningWords(1)
    render(<HomePage />)
    const card = linkTo('/wrong-questions')
    expect(card.textContent).toContain('目前清空')
    expect(card.textContent).not.toMatch(/\d+ 題/)
  })

  it('首頁不顯示沒有依據的畢業進度', () => {
    seedWrongQuestions()
    render(<HomePage />)
    expect(within(linkTo('/wrong-questions')).queryByLabelText(/畢業進度/)).toBeNull()
  })

  it('速查卡在兩頁用同一個名稱', () => {
    render(<HomePage />)
    expect(linkTo('/practice/formulas').textContent).toContain('章節速查卡')
    cleanup()
    render(<PracticeHubPage />)
    expect(linkTo('/practice/formulas?from=practice').textContent).toContain('章節速查卡')
  })
})

describe('預估分數', () => {
  it('首頁與統計頁給出同一個數字', () => {
    const question = getGrammarQuestionsByChapter(getCategories()[0]!.chapters[0]!.id)[0]!
    localStorage.setItem(
      'toeic_answer_history',
      JSON.stringify(
        Array.from({ length: 10 }, (_, i) => ({
          questionId: `${question.id}-${i}`,
          categoryId: question.categoryId,
          isCorrect: i < 8,
          timestamp: Date.now() - DAY,
          source: 'grammar',
        }))
      )
    )
    const score = () => document.querySelector('.font-display')!.textContent
    render(<HomePage />)
    const home = score()
    cleanup()
    render(<StatsPage />)
    expect(home).toMatch(/^\d+$/)
    expect(home).toBe(score())
  })
})
