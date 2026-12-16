'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, ListChecks, Search, Zap } from 'lucide-react'
import {
  getCategories,
  getChapterNumber,
  getGrammarQuestionsByChapter,
  stripOrderPrefix,
  type CategoryMeta,
} from '../../lib/content'
import {
  getChapterAchievements,
  getChapterMasteryMap,
  isChapterAchieved,
  type ChapterMastery,
} from '../../lib/storage'
import { getPathProgress, pathChapterTitle, type PathProgress } from '../../lib/learning-path'
import { EntryCard } from '../../components/EntryCard'
import { cn } from '../../lib/utils'

function chapterHref(id: string): string {
  return `/chapters/${id.split('/').map(encodeURIComponent).join('/')}`
}

/** 分類完成率＝該類中單輪正確率達標（≥80%）過的小章節數 / 該類總章節數。 */
function categoryCompletion(
  category: CategoryMeta,
  masteryMap: Record<string, ChapterMastery>,
  achievements: Record<string, number>
): { rate: number | null; completedCount: number; hasPracticed: boolean } {
  let completedCount = 0
  let hasPracticed = false

  for (const ch of category.chapters) {
    const m = masteryMap[ch.id]
    if (m && (m.uniqueAnsweredCount ?? 0) > 0) {
      hasPracticed = true
    }
    if (isChapterAchieved(ch.id, achievements)) {
      completedCount += 1
      // 已達標的章節定義上就是練過的——即使該章的作答歷史因筆數上限已從 mastery 消失。
      hasPracticed = true
    }
  }

  const total = category.chapters.length
  return {
    rate: hasPracticed && total > 0 ? Math.round((completedCount / total) * 100) : null,
    completedCount,
    hasPracticed,
  }
}

export default function ChaptersPage() {
  const [categories, setCategories] = useState<CategoryMeta[] | null>(null)
  const [mastery, setMastery] = useState<Record<string, ChapterMastery>>({})
  const [achievements, setAchievements] = useState<Record<string, number>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [pathProgress, setPathProgress] = useState<PathProgress | null>(null)
  const [query, setQuery] = useState('')
  const [onlyUnachieved, setOnlyUnachieved] = useState(false)
  /** 篩選中預設全部展開，使用者收起的另外記，才不會動到篩選前的展開狀態。 */
  const [filterCollapsed, setFilterCollapsed] = useState<Set<string>>(new Set())

  useEffect(() => {
    const cats = getCategories()
    const achieved = getChapterAchievements()
    const masteryMap = getChapterMasteryMap()
    setCategories(cats)
    setMastery(masteryMap)
    setAchievements(achieved)
    setPathProgress(getPathProgress(masteryMap, achieved))
    // 預設展開第一類，讓兩層結構一眼看得出來。
    if (cats[0]) setExpanded(new Set([cats[0].id]))
  }, [])

  if (!categories) return <ChaptersSkeleton />

  const totalChapters = categories.reduce((a, c) => a + c.chapters.length, 0)
  let totalCompletedChapters = 0
  let hasAnyPracticed = false

  for (const cat of categories) {
    for (const ch of cat.chapters) {
      const m = mastery[ch.id]
      if (m && (m.uniqueAnsweredCount ?? 0) > 0) {
        hasAnyPracticed = true
      }
      if (isChapterAchieved(ch.id, achievements)) {
        totalCompletedChapters += 1
        // 已達標的章節定義上就是練過的——即使該章的作答歷史因筆數上限已從 mastery 消失。
        hasAnyPracticed = true
      }
    }
  }

  const overallRate =
    hasAnyPracticed && totalChapters > 0
      ? Math.round((totalCompletedChapters / totalChapters) * 100)
      : null

  const normalizedQuery = query.trim().toLowerCase()
  const isFiltering = !!normalizedQuery || onlyUnachieved

  const toggle = (id: string) =>
    (isFiltering ? setFilterCollapsed : setExpanded)((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  // 篩選只決定列出哪些章；大類的章數與完成率一律用完整的 cat 計算。
  const filteredCategories = categories
    .map((cat) => {
      const visibleChapters = cat.chapters.filter((chap) => {
        if (onlyUnachieved && isChapterAchieved(chap.id, achievements)) return false
        if (!normalizedQuery) return true
        return (
          stripOrderPrefix(chap.title).toLowerCase().includes(normalizedQuery) ||
          cat.title.toLowerCase().includes(normalizedQuery)
        )
      })
      return { cat, visibleChapters }
    })
    .filter(({ visibleChapters }) => visibleChapters.length > 0)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link
            href="/practice"
            aria-label="返回練習中心"
            className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--mu)] hover:bg-[var(--sf2)] lg:hidden"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-[19px] font-bold text-[var(--tx)]">文法章節</h1>
            <p className="mt-0.5 text-xs text-[var(--mu)]">
              {categories.length} 大類 · {totalChapters} 章
              {overallRate !== null && ` · 整體達標 ${overallRate}%`}
            </p>
          </div>
        </div>
      </div>

      <EntryCard
        href="/path"
        title="學習路徑"
        icon={<ListChecks className="h-3.5 w-3.5 shrink-0 text-[var(--pr)]" />}
        action="看順序"
        emphasis
        description={
          pathProgress?.next
            ? `目前在第 ${pathProgress.next.stage.order} 站 · ${pathProgress.next.stage.title}，下一章是${pathChapterTitle(pathProgress.next.chapterId)}。`
            : pathProgress
              ? `${pathProgress.totalCount} 章全部達標，去模擬考驗收。`
              : '不知道先學哪一章？不照章節編號的十站建議順序，跨大類重排過。'
        }
      />

      {/* 搜尋與只看未達標篩選 */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--mu)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setFilterCollapsed(new Set())
            }}
            placeholder="搜尋章節名稱或主題…"
            aria-label="搜尋文法章節"
            className="min-h-[44px] w-full rounded-2xl border border-[var(--ln)] bg-[var(--sf2)] py-2 pl-10 pr-4 text-sm text-[var(--tx)] placeholder:text-[var(--fa)] focus:border-[var(--pr)]"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setOnlyUnachieved((v) => !v)
            setFilterCollapsed(new Set())
          }}
          aria-pressed={onlyUnachieved}
          className={cn(
            'min-h-[44px] shrink-0 rounded-2xl border px-4 text-xs font-semibold transition-colors',
            onlyUnachieved
              ? 'border-[var(--pr-ln)] bg-[var(--pr-sf)] text-[var(--pr)]'
              : 'border-[var(--ln)] bg-[var(--sf)] text-[var(--mu)] hover:text-[var(--tx)]'
          )}
        >
          只看未達標
        </button>
      </div>

      {filteredCategories.length === 0 ? (
        <div className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] px-6 py-10 text-center text-xs text-[var(--mu)]">
          找不到符合條件的章節，試試其他關鍵字或關閉篩選。
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredCategories.map(({ cat, visibleChapters }) => {
            const isOpen = isFiltering ? !filterCollapsed.has(cat.id) : expanded.has(cat.id)
            const { rate } = categoryCompletion(cat, mastery, achievements)

            return (
              <section
                key={cat.id}
                className="overflow-hidden rounded-2xl border border-[var(--ln)] bg-[var(--sf)]"
              >
              <button
                type="button"
                onClick={() => toggle(cat.id)}
                aria-expanded={isOpen}
                className="flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-[var(--sf2)]"
              >
                <span className="font-mono text-xs font-bold text-[var(--fa)]">{cat.prefix}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-[var(--tx)]">
                    {cat.title}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[var(--mu)]">
                    {cat.chapters.length} 章 · {cat.questionCount} 題
                    {rate !== null ? ` · ${rate}%` : ' · 尚未練習'}
                  </span>
                </span>
                {rate !== null && (
                  <span className="w-16 shrink-0">
                    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-[var(--sf2)]">
                      <span
                        className="block h-full rounded-full bg-[var(--pr)] transition-all duration-300"
                        style={{ width: `${rate}%` }}
                      />
                    </span>
                  </span>
                )}
                {isOpen ? (
                  <ChevronDown className="h-4 w-4 shrink-0 text-[var(--mu)]" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--mu)]" />
                )}
              </button>

              {isOpen && (
                <ul className="animate-fade-in border-t border-[var(--ln)]">
                  {visibleChapters.map((chap) => {
                    const m = mastery[chap.id]
                    const chapQCount = getGrammarQuestionsByChapter(chap.id).length
                    const uniqueDone = m?.uniqueAnsweredCount ?? 0
                    const isAchieved = isChapterAchieved(chap.id, achievements)

                    return (
                      <li key={chap.id}>
                        <Link
                          href={chapterHref(chap.id)}
                          className="flex items-center gap-3 border-b border-[var(--ln)] px-4 py-3 transition-colors last:border-b-0 hover:bg-[var(--sf2)]"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate text-[13px] text-[var(--tx)]">
                                第 {getChapterNumber(chap.id) ?? chap.order} 章 ·{' '}
                                {stripOrderPrefix(chap.title)}
                              </span>
                              {chap.quickTips && (
                                <Zap
                                  className="h-3 w-3 shrink-0 text-[var(--pr)]"
                                  aria-label="含秒殺公式"
                                />
                              )}
                              {isAchieved && (
                                // 完成是進度，用主色；綠色專屬於「這一題答對了」。
                                <CheckCircle2
                                  className="h-3.5 w-3.5 shrink-0 text-[var(--pr)]"
                                  aria-label="已完成 (練這章單輪正確率 80% 以上)"
                                />
                              )}
                            </span>
                            <span className="mt-1 block h-1 w-full overflow-hidden rounded-full bg-[var(--sf2)]">
                              <span
                                className={cn(
                                  'block h-full rounded-full transition-all duration-300',
                                  m ? 'bg-[var(--pr)]' : 'bg-transparent'
                                )}
                                style={{ width: `${m?.accuracyRate ?? 0}%` }}
                              />
                            </span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span
                              className={cn(
                                'block text-xs font-bold',
                                isAchieved ? 'text-[var(--pr)]' : 'text-[var(--mu)]'
                              )}
                            >
                              {m ? `${m.accuracyRate}%` : '—'}
                            </span>
                            {m && uniqueDone < chapQCount && (
                              <span className="block text-[10px] font-normal text-[var(--mu)]">
                                ({uniqueDone}/{chapQCount}題)
                              </span>
                            )}
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )
        })}
        </div>
      )}
    </div>
  )
}

function ChaptersSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-3">
      <div className="h-10 w-48 rounded-md bg-[var(--sf2)]" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="h-[68px] rounded-2xl bg-[var(--sf2)]" />
      ))}
    </div>
  )
}
