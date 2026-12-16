'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BookOpen, ChevronRight, FileText, Flame, Sparkles, Zap } from 'lucide-react'
import {
  getCategoryStats,
  getDailyProgress,
  getPracticeCalendar,
  getPracticedDayCount,
  getProfile,
  getVocabMasteryMap,
  getWeakVocabStats,
  getWrongQuestionList,
  type CalendarDay,
  type CategoryStat,
  type DailyProgress,
} from '../lib/storage'
import { getCategoryLabel, getFormulaCards, getVocabById } from '../lib/content'
import { estimateToeicScore } from '../lib/toeicScore'
import { ProgressRing } from '../components/ui/ProgressRing'
import { DailyTaskCard } from '../components/DailyTaskCard'
import { PracticeCalendar } from '../components/PracticeCalendar'
import { ThemeToggle } from '../components/ThemeToggle'
import { Button } from '../components/ui/Button'
import { GraduationDots } from '../components/GraduationDots'

/** 設計 01：15 分鐘 ≒ 單字 10 個＋文法 5 題＋閱讀 1 篇。 */
const TASKS = [
  {
    key: 'vocab' as const,
    title: '單字複習',
    subtitle: '10 個 · 約 4 分鐘',
    minutes: 4,
    href: '/practice/vocab',
    icon: <BookOpen className="h-5 w-5" />,
    shortcut: '1',
  },
  {
    key: 'grammar' as const,
    title: '文法練習',
    subtitle: '5 題 · 約 6 分鐘',
    minutes: 6,
    href: '/practice/grammar',
    icon: <Sparkles className="h-5 w-5" />,
    shortcut: '2',
  },
  {
    key: 'reading' as const,
    title: '閱讀理解',
    subtitle: '1 篇 · 約 5 分鐘',
    minutes: 5,
    href: '/practice/reading',
    icon: <FileText className="h-5 w-5" />,
    shortcut: '3',
  },
]

interface HomeSnapshot {
  progress: DailyProgress
  wrongCount: number
  wrongPreview: { categoryId: string; count: number }[]
  stats: CategoryStat[]
  calendar: CalendarDay[]
  practicedDays: number
  vocabCount: number
  weakVocabCount: number
  /** 卡片上直接秀出來的前幾個弱點單字 */
  weakVocabPreview: string[]
  totalAnswered: number
  totalCorrect: number
  reminderTime: string
  reminderEnabled: boolean
  formulaCardCount: number
}

function buildSnapshot(): HomeSnapshot {
  const wrongList = getWrongQuestionList()
  const byCategory: Record<string, number> = {}
  for (const w of wrongList) byCategory[w.categoryId] = (byCategory[w.categoryId] ?? 0) + 1

  const stats = getCategoryStats()
  const profile = getProfile()
  const weakVocab = getWeakVocabStats()

  return {
    progress: getDailyProgress(),
    wrongCount: wrongList.filter((w) => w.consecutiveCorrect < 2).length,
    wrongPreview: Object.entries(byCategory)
      .map(([categoryId, count]) => ({ categoryId, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3),
    stats,
    calendar: getPracticeCalendar(84),
    practicedDays: getPracticedDayCount(),
    vocabCount: Object.values(getVocabMasteryMap()).filter((v) => v.level >= 2).length,
    weakVocabCount: weakVocab.length,
    weakVocabPreview: weakVocab
      .slice(0, 3)
      .map((s) => getVocabById(s.vocabId)?.word)
      .filter((w): w is string => !!w),
    totalAnswered: stats.reduce((a, c) => a + c.totalAnswered, 0),
    totalCorrect: stats.reduce((a, c) => a + c.correctCount, 0),
    reminderTime: profile.reminderTime,
    reminderEnabled: profile.reminderEnabled,
    formulaCardCount: getFormulaCards().length,
  }
}

export default function HomePage() {
  const router = useRouter()
  const [snap, setSnap] = useState<HomeSnapshot | null>(null)

  useEffect(() => {
    setSnap(buildSnapshot())

    const handleUpdate = () => {
      setSnap(buildSnapshot())
    }
    window.addEventListener('toeic_storage_update', handleUpdate)
    window.addEventListener('storage', handleUpdate)
    return () => {
      window.removeEventListener('toeic_storage_update', handleUpdate)
      window.removeEventListener('storage', handleUpdate)
    }
  }, [])

  const doneMap = snap
    ? {
        vocab: snap.progress.vocabCompleted,
        grammar: snap.progress.grammarCompleted,
        reading: snap.progress.readingCompleted,
      }
    : null

  // 設計 11：數字鍵 1–3 直接開啟對應任務。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      const task = TASKS.find((t) => t.shortcut === e.key)
      if (task) router.push(task.href)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [router])

  if (!snap || !doneMap) return <HomeSkeleton />

  const completedCount = TASKS.filter((t) => doneMap[t.key]).length
  const remainingMinutes = TASKS.filter((t) => !doneMap[t.key]).reduce((a, t) => a + t.minutes, 0)
  const allDone = completedCount === TASKS.length

  const weakest = [...snap.stats].sort((a, b) => a.accuracyRate - b.accuracyRate)[0]
  const nextTask = TASKS.find((t) => !doneMap[t.key])

  const overallAccuracy =
    snap.totalAnswered > 0 ? Math.round((snap.totalCorrect / snap.totalAnswered) * 100) : 0
  const scoreData = estimateToeicScore({ totalAnswered: snap.totalAnswered, overallAccuracy })

  return (
    <div className="flex flex-col gap-5">
      {/* 標題列 */}
      <div className="flex items-center justify-between gap-2 overflow-hidden">
        <div className="min-w-0 shrink">
          <div className="flex items-baseline gap-2">
            <h1 className="truncate text-[19px] font-bold text-[var(--tx)]">
              {new Date().toLocaleDateString('zh-TW', {
                month: 'long',
                day: 'numeric',
                weekday: 'short',
              })}
            </h1>
            <span className="shrink-0 text-xs text-[var(--mu)]">今日練習</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-ln)] bg-[var(--pr-sf)] px-3 py-1 text-xs font-bold text-[var(--pr)]">
            <Flame className="h-3.5 w-3.5" />
            連續 {snap.progress.streak} 天
          </span>
          <div className="lg:hidden">
            <ThemeToggle compact />
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
        {/* 左欄：任務流程 */}
        <div className="flex min-w-0 flex-col gap-4">
          {/* 焦點進度 Hero 卡：手機置中、桌機橫向左環右文案 */}
          <section className="flex flex-col items-center gap-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5 sm:p-6 lg:flex-row lg:items-center lg:gap-6">
            <div className="shrink-0">
              <ProgressRing completed={completedCount} total={TASKS.length} size={132} strokeWidth={10} />
            </div>

            <div className="flex w-full min-w-0 flex-1 flex-col items-center gap-3 text-center lg:items-start lg:text-left">
              {allDone ? (
                <div className="animate-fade-in space-y-1">
                  <p className="text-[16px] font-bold text-[var(--tx)]">今天的 15 分鐘做完了</p>
                  <p className="text-xs leading-relaxed text-[var(--mu)]">
                    連續第 {snap.progress.streak} 天
                    {snap.reminderEnabled && ` · 明天 ${snap.reminderTime} 提醒你`}
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
                    <span className="rounded-md bg-[var(--pr-sf)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr)]">
                      每日 15 分鐘
                    </span>
                    <span className="text-xs font-medium text-[var(--mu)]">
                      還差 {remainingMinutes} 分鐘
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--mu)]">
                    {weakest
                      ? `今天建議優先加強「${getCategoryLabel(weakest.categoryId)}」（目前 ${weakest.accuracyRate}%），練完會重新估分。`
                      : '完成三項任務後即可建立第一份弱項診斷與估分。'}
                  </p>
                </div>
              )}

              {!allDone && nextTask && (
                <Link href={nextTask.href} className="w-full lg:max-w-[260px]">
                  <Button variant="primary" className="w-full">
                    繼續{nextTask.title} →
                    <kbd className="ml-1.5 hidden rounded border border-current/25 px-1.5 py-0.5 font-mono text-[10px] opacity-80 lg:inline">
                      {nextTask.shortcut}
                    </kbd>
                  </Button>
                </Link>
              )}
            </div>
          </section>

          {/* 今日三項任務 */}
          <section className="flex min-w-0 flex-col gap-2.5">
            <div className="flex items-baseline justify-between px-1">
              <h2 className="text-xs font-bold tracking-wider text-[var(--mu)]">今日 15 分鐘</h2>
              <span className="text-[11px] text-[var(--mu)]">
                <span className="lg:hidden">
                  已完成 {TASKS.filter((t) => doneMap[t.key]).reduce((a, t) => a + t.minutes, 0)} / 15 分鐘
                </span>
                <span className="hidden lg:inline">鍵盤 1–3 可直接開始</span>
              </span>
            </div>
            {TASKS.map((task) => (
              <DailyTaskCard
                key={task.key}
                title={task.title}
                subtitle={task.subtitle}
                icon={task.icon}
                completed={doneMap[task.key]}
                highlighted={nextTask?.key === task.key}
                href={task.href}
                resultText={`已完成 · 約 ${task.minutes} 分`}
                shortcut={task.shortcut}
              />
            ))}
          </section>

          {/* 精簡雙欄複習快捷列（錯題本 + 單字複習本），縮短手機首屏捲動 */}
          {(snap.wrongCount > 0 || snap.weakVocabCount > 0) && (
            <section className="grid grid-cols-2 gap-2.5">
              <Link
                href="/wrong-questions"
                className="flex flex-col justify-between gap-2 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-3.5 transition-colors hover:border-[var(--pr-ln)] sm:p-4"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-medium text-[var(--mu)]">錯題本</span>
                  <GraduationDots consecutiveCorrect={snap.wrongCount > 0 ? 1 : 2} className="text-[10px]" />
                </div>
                <div>
                  <p className="text-[15px] font-bold text-[var(--tx)]">
                    {snap.wrongCount > 0 ? `${snap.wrongCount} 題待複習` : '目前清空'}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--mu)]">
                    {snap.wrongPreview[0]
                      ? `${getCategoryLabel(snap.wrongPreview[0].categoryId)} ${snap.wrongPreview[0].count} 題`
                      : '連對 2 次畢業'}
                  </p>
                </div>
              </Link>

              <Link
                href="/vocab-review"
                className="flex flex-col justify-between gap-2 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-3.5 transition-colors hover:border-[var(--pr-ln)] sm:p-4"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-medium text-[var(--mu)]">單字複習本</span>
                  {snap.weakVocabPreview[0] && (
                    <span className="max-w-[84px] truncate font-mono text-[11px] text-[var(--mu)]">
                      {snap.weakVocabPreview[0]}
                    </span>
                  )}
                </div>
                <div>
                  <p className="text-[15px] font-bold text-[var(--tx)]">
                    {snap.weakVocabCount > 0 ? `${snap.weakVocabCount} 字到期` : '進度良好'}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--mu)]">
                    {snap.weakVocabPreview.length > 1
                      ? snap.weakVocabPreview.slice(0, 2).join(' · ')
                      : 'SRS 間隔排程'}
                  </p>
                </div>
              </Link>
            </section>
          )}

          {/* 精簡橫向速查卡與全部練習入口 */}
          <div className="flex flex-col gap-2">
            <Link
              href="/practice/formulas"
              className="flex min-h-[52px] items-center justify-between gap-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] px-4 py-3 text-sm font-medium text-[var(--tx)] transition-colors hover:border-[var(--pr-ln)]"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Zap className="h-4 w-4 shrink-0 text-[var(--pr)]" />
                <span className="truncate">章節速查卡 · {snap.formulaCardCount} 張秒殺公式</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--mu)]" />
            </Link>

            <Link
              href="/practice"
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-2xl border border-dashed border-[var(--ln)] px-4 text-xs font-semibold text-[var(--mu)] transition-colors hover:border-[var(--pr-ln)] hover:text-[var(--pr)]"
            >
              全部練習方式 · 模擬考、學習路徑、章節 <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* 全部完成後低調的加練入口 */}
          {allDone && (
            <section className="animate-fade-in space-y-2.5">
              <h2 className="px-1 text-xs font-bold tracking-wider text-[var(--mu)]">還想多練一點？</h2>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Link
                  href="/practice/mock"
                  className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4 text-sm font-semibold text-[var(--tx)] transition-colors hover:border-[var(--pr-ln)]"
                >
                  模擬考
                  <span className="mt-0.5 block text-xs font-normal text-[var(--mu)]">整份計時測驗</span>
                </Link>
                {snap.weakVocabCount > 0 && (
                  <Link
                    href="/practice/vocab?mode=weak"
                    className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4 text-sm font-semibold text-[var(--tx)] transition-colors hover:border-[var(--pr-ln)]"
                  >
                    弱點單字
                    <span className="mt-0.5 block text-xs font-normal text-[var(--mu)]">
                      常錯與該複習的 {snap.weakVocabCount} 個字
                    </span>
                  </Link>
                )}
                {weakest && (
                  <Link
                    href={`/practice/grammar?category=${encodeURIComponent(weakest.categoryId)}`}
                    className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4 text-sm font-semibold text-[var(--tx)] transition-colors hover:border-[var(--pr-ln)] sm:col-span-2"
                  >
                    弱項加練 · {getCategoryLabel(weakest.categoryId)}
                    <span className="mt-0.5 block text-xs font-normal text-[var(--mu)]">
                      目前正確率 {weakest.accuracyRate}% · 立即刷 5 題
                    </span>
                  </Link>
                )}
              </div>
            </section>
          )}
        </div>

        {/* 右欄：統一學習動能面板（預估分數 → 練習日曆 → 文法弱項） */}
        <aside className="flex flex-col gap-4">
          <section className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xs font-medium text-[var(--mu)]">預估多益成績</h2>
                <p className="mt-1 font-display tabular-nums text-[var(--tx)]">
                  {scoreData.displayScore}
                </p>
              </div>
              <span className="rounded-md border border-[var(--pr-ln)] bg-[var(--pr-sf)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr)]">
                {scoreData.levelName}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <MiniStat label="總答題" value={snap.totalAnswered} />
              <MiniStat label="正確率" value={`${overallAccuracy}%`} accent />
              <MiniStat label="已熟單字" value={snap.vocabCount} />
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-bold text-[var(--tx)]">42 天練習足跡</h2>
              <span className="font-mono text-xs text-[var(--mu)]">累計 {snap.practicedDays} 天</span>
            </div>
            <PracticeCalendar days={snap.calendar.slice(-42)} cellSize={22} />
          </section>

          {snap.stats.length > 0 && (
            <section className="space-y-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-bold text-[var(--tx)]">文法弱項 Top 3</h2>
                <Link
                  href="/stats"
                  className="text-xs font-semibold text-[var(--pr)] hover:opacity-80"
                >
                  完整統計 →
                </Link>
              </div>
              <div className="space-y-3">
                {[...snap.stats]
                  .sort((a, b) => a.accuracyRate - b.accuracyRate)
                  .slice(0, 3)
                  .map((s) => (
                    <Link
                      key={s.categoryId}
                      href={`/practice/grammar?category=${encodeURIComponent(s.categoryId)}`}
                      className="group block space-y-1.5 rounded-xl border border-transparent py-1 transition-colors hover:border-[var(--ln)]"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-[var(--tx)] group-hover:text-[var(--pr)]">
                          {getCategoryLabel(s.categoryId)}
                        </span>
                        <span className="flex shrink-0 items-center gap-2 font-mono">
                          <span className="font-bold text-[var(--tx)]">{s.accuracyRate}%</span>
                          <span className="font-sans text-[11px] font-semibold text-[var(--pr)]">
                            加練 →
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--sf2)]">
                        <div
                          className="h-full rounded-full bg-[var(--pr)]"
                          style={{ width: `${Math.max(4, s.accuracyRate)}%` }}
                        />
                      </div>
                    </Link>
                  ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}

function MiniStat({
  label,
  value,
  accent,
}: {
  label: string
  value: React.ReactNode
  accent?: boolean
}) {
  return (
    <div className="rounded-xl border border-[var(--ln)] bg-[var(--sf2)] px-2.5 py-2.5 text-center">
      <div
        className={`font-mono text-base font-bold tabular-nums ${
          accent ? 'text-[var(--pr)]' : 'text-[var(--tx)]'
        }`}
      >
        {value}
      </div>
      <div className="mt-0.5 text-[11px] text-[var(--mu)]">{label}</div>
    </div>
  )
}

function HomeSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-5">
      <div className="h-10 w-40 rounded-md bg-[var(--sf2)]" />
      <div className="h-[248px] rounded-2xl bg-[var(--sf2)]" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-[72px] rounded-2xl bg-[var(--sf2)]" />
      ))}
    </div>
  )
}
