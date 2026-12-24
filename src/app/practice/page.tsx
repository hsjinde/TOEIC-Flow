'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  BookOpen,
  Check,
  ChevronRight,
  FileText,
  Layers,
  ListChecks,
  Sparkles,
  Timer,
  Zap,
} from 'lucide-react'
import {
  getCategories,
  getFormulaCards,
  getMockDurationMinutes,
  getMockExams,
  getVocabItems,
  getWrongQuestionItems,
} from '../../lib/content'
import {
  getChapterAchievements,
  getChapterMasteryMap,
  getDailyProgress,
  getMockResults,
  getWeakVocabStats,
  isChapterAchieved,
} from '../../lib/storage'
import { getPathProgress, pathChapterTitle } from '../../lib/learning-path'
import { Button } from '../../components/ui/Button'
import { EntryCard } from '../../components/EntryCard'
import { cn } from '../../lib/utils'

/** 與首頁同一份定義：15 分鐘 ≒ 單字 10 個＋文法 5 題＋閱讀 1 篇。 */
const DAILY_TASKS = [
  {
    key: 'vocab' as const,
    title: '單字複習',
    shortMeta: '10 個',
    href: '/practice/vocab?from=practice',
    icon: BookOpen,
  },
  {
    key: 'grammar' as const,
    title: '文法練習',
    shortMeta: '5 題',
    href: '/practice/grammar?from=practice',
    icon: Sparkles,
  },
  {
    key: 'reading' as const,
    title: '閱讀理解',
    shortMeta: '1 篇',
    href: '/practice/reading?from=practice',
    icon: FileText,
  },
]

interface HubSnapshot {
  done: Record<'vocab' | 'grammar' | 'reading', boolean>
  chapterCount: number
  categoryCount: number
  achievedChapters: number
  pathStageOrder: number | null
  pathStageTotal: number
  pathStageTitle: string
  pathCompletedChapters: number
  pathTotalChapters: number
  pathText: string
  wrongCount: number
  weakVocabCount: number
  totalVocabCount: number
  formulaCardCount: number
  mockQuestionCount: number
  lastMockScore: number | null
}

function buildSnapshot(): HubSnapshot {
  const categories = getCategories()
  const chapters = categories.flatMap((c) => c.chapters)
  const achievements = getChapterAchievements()
  const masteryMap = getChapterMasteryMap()
  const path = getPathProgress(masteryMap, achievements)
  const progress = getDailyProgress()
  const mockResults = getMockResults()
  const lastMock = mockResults[mockResults.length - 1] ?? null
  const weakVocab = getWeakVocabStats()

  return {
    done: {
      vocab: progress.vocabCompleted,
      grammar: progress.grammarCompleted,
      reading: progress.readingCompleted,
    },
    chapterCount: chapters.length,
    categoryCount: categories.length,
    achievedChapters: chapters.filter((ch) => isChapterAchieved(ch.id, achievements)).length,
    pathStageOrder: path.next?.stage.order ?? null,
    pathStageTotal: path.stages.length,
    pathStageTitle: path.next?.stage.title ?? '全站已完成',
    pathCompletedChapters: path.achievedCount,
    pathTotalChapters: path.totalCount,
    pathText: path.next
      ? `下一步：${pathChapterTitle(path.next.chapterId)}`
      : `${path.totalCount} 章全部達標，建議直接模擬考驗收`,
    wrongCount: getWrongQuestionItems().filter((w) => w.record.consecutiveCorrect < 2).length,
    weakVocabCount: weakVocab.length,
    totalVocabCount: getVocabItems().length,
    formulaCardCount: getFormulaCards().length,
    mockQuestionCount: getMockExams()[0]?.sections.reduce((a, s) => a + s.questions.length, 0) ?? 0,
    lastMockScore: lastMock?.estimatedScore ?? null,
  }
}

/**
 * 練習中心：全站所有練習與複習入口的單一目錄。
 * 永遠列出全部入口，數字為 0 時調整文案不隱藏卡片。
 */
export default function PracticeHubPage() {
  const [snap, setSnap] = useState<HubSnapshot | null>(null)

  useEffect(() => {
    setSnap(buildSnapshot())
    const onUpdate = () => setSnap(buildSnapshot())
    window.addEventListener('toeic_storage_update', onUpdate)
    window.addEventListener('storage', onUpdate)
    return () => {
      window.removeEventListener('toeic_storage_update', onUpdate)
      window.removeEventListener('storage', onUpdate)
    }
  }, [])

  if (!snap) return <HubSkeleton />

  const completedTasks = DAILY_TASKS.filter((t) => snap.done[t.key]).length
  const pathPercent =
    snap.pathTotalChapters > 0
      ? Math.round((snap.pathCompletedChapters / snap.pathTotalChapters) * 100)
      : 0

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[19px] font-bold text-[var(--tx)]">練習中心</h1>
        <p className="mt-1 max-w-[var(--measure)] text-xs text-[var(--mu)]">
          選擇今日任務、系統學習或弱項專攻，所有練習工具皆收錄於此
        </p>
      </div>

      {/* 1. 今日 15 分鐘：3 欄等寬緊湊方塊，徹底消除奇數空白 */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-xs font-bold tracking-wider text-[var(--mu)]">
            今日任務 · {completedTasks}/{DAILY_TASKS.length} 完成
          </h2>
          <span className="text-[11px] text-[var(--mu)]">每天 15 分鐘</span>
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          {DAILY_TASKS.map((task) => {
            const Icon = task.icon
            const isDone = snap.done[task.key]
            return (
              <Link
                key={task.key}
                href={task.href}
                className={cn(
                  'flex flex-col justify-between gap-3 rounded-2xl border p-3.5 transition-colors sm:p-4',
                  isDone
                    ? 'border-[var(--ln)] bg-[var(--sf)] opacity-75 hover:opacity-100'
                    : 'border-[var(--pr-ln)] bg-[var(--sf)] hover:bg-[var(--pr-sf)]'
                )}
              >
                <div
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-xl',
                    isDone
                      ? 'bg-[var(--sf2)] text-[var(--mu)]'
                      : 'bg-[var(--pr-sf)] text-[var(--pr)]'
                  )}
                >
                  {isDone ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                </div>
                <div>
                  <h3 className="text-[13px] font-semibold text-[var(--tx)] sm:text-sm">
                    {task.title}
                  </h3>
                  <p
                    className={cn(
                      'mt-0.5 text-[11px] font-medium',
                      isDone ? 'text-[var(--mu)]' : 'text-[var(--pr)]'
                    )}
                  >
                    {isDone ? '已完成 · 重做' : task.shortMeta}
                  </p>
                </div>
              </Link>
            )
          })}
        </div>
      </section>

      {/* 2. 系統化學習：2 欄均衡（學習路徑進度焦點卡 + 文法章節總覽） */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-xs font-bold tracking-wider text-[var(--mu)]">系統化學習</h2>
          <span className="text-[11px] text-[var(--mu)]">按依賴順序或主題閱讀</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Link
            href="/path"
            className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--pr-ln)] bg-[var(--sf)] p-4 transition-colors hover:bg-[var(--pr-sf)] sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="flex items-center gap-1.5 text-[15px] font-bold text-[var(--tx)]">
                  <ListChecks className="h-4 w-4 text-[var(--pr)]" />
                  學習路徑
                </h3>
                <p className="text-xs font-semibold text-[var(--pr)]">
                  {snap.pathStageOrder
                    ? `第 ${snap.pathStageOrder} 站 / 共 ${snap.pathStageTotal} 站 · ${snap.pathStageTitle}`
                    : `全部 ${snap.pathStageTotal} 站已達標`}
                </p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-[var(--pr)]" />
            </div>
            <div className="space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--sf2)]">
                <div
                  className="h-full rounded-full bg-[var(--pr)] transition-[width] duration-300"
                  style={{ width: `${Math.max(4, pathPercent)}%` }}
                />
              </div>
              <p className="truncate text-xs text-[var(--mu)]">{snap.pathText}</p>
            </div>
          </Link>

          <Link
            href="/chapters"
            className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4 transition-colors hover:border-[var(--pr-ln)] sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="flex items-center gap-1.5 text-[15px] font-bold text-[var(--tx)]">
                  <Layers className="h-4 w-4 text-[var(--pr)]" />
                  文法章節總覽
                </h3>
                <p className="text-xs text-[var(--mu)]">
                  {snap.categoryCount} 大類 · {snap.chapterCount} 章 · 已達標 {snap.achievedChapters} 章
                </p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-[var(--mu)]" />
            </div>
            <p className="text-xs leading-relaxed text-[var(--mu)]">
              按多益文法主題歸檔方便查閱與單章刷題；照難度學請走左側學習路徑。
            </p>
          </Link>
        </div>
      </section>

      {/* 3. 弱點複習與速查：3 欄均衡，無孤單缺格 */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-xs font-bold tracking-wider text-[var(--mu)]">弱點複習與速查</h2>
          <span className="text-[11px] text-[var(--mu)]">系統記住你還不熟的點</span>
        </div>
        <div className="grid gap-2.5 md:grid-cols-3">
          <EntryCard
            href="/wrong-questions"
            title="錯題本"
            badge={snap.wrongCount > 0 ? `${snap.wrongCount} 題待複習` : '0 題'}
            description={
              snap.wrongCount > 0
                ? '答錯自動收入，連續答對 2 次畢業。'
                : '目前無待複習錯題，答錯會自動收入。'
            }
          />
          <EntryCard
            href="/vocab-review"
            title="單字複習本"
            badge={snap.weakVocabCount > 0 ? `${snap.weakVocabCount} 個字要加強` : `全庫 ${snap.totalVocabCount} 字`}
            description={
              snap.weakVocabCount > 0
                ? '常錯、到期與不熟的字，最弱的排前面。'
                : '目前沒有要加強的字，可隨時翻閱全庫單字。'
            }
          />
          <EntryCard
            href="/practice/formulas?from=practice"
            title="章節速查卡"
            icon={<Zap className="h-3.5 w-3.5 text-[var(--pr)]" />}
            badge={`${snap.formulaCardCount} 張`}
            description="考前快速翻閱決策樹與句型總表。"
          />
        </div>
      </section>

      {/* 4. 全真驗收：專屬全寬模擬考卡片 */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-xs font-bold tracking-wider text-[var(--mu)]">全真驗收</h2>
          <span className="text-[11px] text-[var(--mu)]">整份計時，作答期間不顯示對錯</span>
        </div>
        <div className="flex flex-col gap-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex items-center gap-1.5 text-[16px] font-bold text-[var(--tx)]">
                <Timer className="h-4 w-4 text-[var(--pr)]" />
                模擬考模式
              </h3>
              <span className="rounded-md border border-[var(--pr-ln)] bg-[var(--pr-sf)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr)]">
                Part 5 / 6 / 7 混合
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--mu)]">
              {snap.mockQuestionCount > 0 ? (
                <>
                  {snap.mockQuestionCount} 題 · 限時 {getMockDurationMinutes(snap.mockQuestionCount)} 分鐘
                  {snap.lastMockScore !== null && (
                    <>
                      {' · 上次估分 '}
                      <span className="font-mono font-bold text-[var(--tx)]">
                        {snap.lastMockScore} 分
                      </span>
                    </>
                  )}
                </>
              ) : (
                '模擬考題庫是空的，重新建置題庫後再回來。'
              )}
            </p>
          </div>
          <Link href="/practice/mock" className="w-full shrink-0 lg:w-auto lg:min-w-[200px]">
            <Button variant="primary" className="w-full">
              開始模擬考 →
            </Button>
          </Link>
        </div>
      </section>
    </div>
  )
}

function HubSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-4">
      <div className="h-10 w-40 rounded-md bg-[var(--sf2)]" />
      <div className="grid grid-cols-3 gap-2.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-[var(--sf2)]" />
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-24 rounded-2xl bg-[var(--sf2)]" />
      ))}
    </div>
  )
}
