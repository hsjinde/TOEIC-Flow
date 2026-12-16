'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Award, Target, Flame, BookOpen, ListChecks } from 'lucide-react'
import {
  getDeduplicatedAnswerHistory,
  getCategoryStats,
  getDailyProgress,
  getPracticeCalendar,
  getPracticedDayCount,
  getProfile,
  getVocabMasteryMap,
  getVocabStats,
  getWrongQuestionList,
  seedDemoData,
  VOCAB_STATUS_LABELS,
  type CalendarDay,
  type CategoryStat,
  type VocabStatus,
} from '../../lib/storage'
import { getCategories, getVocabById } from '../../lib/content'
import { estimateToeicScore } from '../../lib/toeicScore'
import { RadarChart, type RadarAxis } from '../../components/RadarChart'
import { PracticeCalendar } from '../../components/PracticeCalendar'
import { WeaknessCards } from '../../components/WeaknessCards'
import { Button } from '../../components/ui/Button'
import { useIsDesktop } from '../../lib/useIsDesktop'

/** 設計 06 空狀態：低於這個題數還看不出弱項，直接給下一步而不是空圖。 */
const MIN_TOTAL_FOR_ANALYSIS = 10
/** 設計 06：雷達圖每類至少 3 題才算有樣本。 */
const MIN_PER_CATEGORY = 3

interface StatsSnapshot {
  stats: CategoryStat[]
  calendar: CalendarDay[]
  totalAnswered: number
  totalCorrect: number
  vocabCount: number
  streak: number
  practicedDays: number
  wrongCountByCategory: Record<string, number>
  chapterCountByCategory: Record<string, number>
  scoreDelta: number | null
  targetScore: number
  weakVocab: WeakVocabRow[]
  weakVocabCount: number
}

interface WeakVocabRow {
  vocabId: string
  word: string
  meaning: string
  wrongCount: number
  attempts: number
  accuracyRate: number
  status: VocabStatus
}

/** 統計頁只給前幾個最該複習的字，完整清單在 /vocab-review。 */
const WEAK_VOCAB_PREVIEW = 5

function buildSnapshot(): StatsSnapshot {
  const stats = getCategoryStats()
  const history = getDeduplicatedAnswerHistory()
  const vocabMap = getVocabMasteryMap()
  const progress = getDailyProgress()

  const totalAnswered = stats.reduce((acc, cur) => acc + cur.totalAnswered, 0)
  const totalCorrect = stats.reduce((acc, cur) => acc + cur.correctCount, 0)

  const wrongCountByCategory: Record<string, number> = {}
  const chapterSets: Record<string, Set<string>> = {}
  for (const record of getWrongQuestionList()) {
    wrongCountByCategory[record.categoryId] = (wrongCountByCategory[record.categoryId] ?? 0) + 1
    const hashAt = record.questionId.indexOf('#')
    if (hashAt > 0) {
      const set = chapterSets[record.categoryId] ?? new Set<string>()
      set.add(record.questionId.slice(0, hashAt))
      chapterSets[record.categoryId] = set
    }
  }
  const chapterCountByCategory: Record<string, number> = {}
  for (const [cat, set] of Object.entries(chapterSets)) chapterCountByCategory[cat] = set.size

  // 常錯／到期的單字。查不到字的舊紀錄（筆記改過檔名）直接略過。
  const weakVocabStats = getVocabStats().filter((s) => s.status !== 'mastered')
  const weakVocab: WeakVocabRow[] = []
  for (const stat of weakVocabStats) {
    if (weakVocab.length >= WEAK_VOCAB_PREVIEW) break
    const item = getVocabById(stat.vocabId)
    if (!item) continue
    weakVocab.push({
      vocabId: stat.vocabId,
      word: item.word,
      meaning: item.meaning,
      wrongCount: stat.wrongCount,
      attempts: stat.attempts,
      accuracyRate: stat.accuracyRate,
      status: stat.status,
    })
  }

  // 設計 05 的「近 30 天 +45」：拿「30 天前為止」的估分跟現在比。
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000
  const older = history.filter((e) => e.timestamp < cutoff)
  let scoreDelta: number | null = null
  if (older.length > 0 && totalAnswered > older.length) {
    const olderCorrect = older.filter((e) => e.isCorrect).length
    const before = estimateToeicScore({
      totalAnswered: older.length,
      overallAccuracy: Math.round((olderCorrect / older.length) * 100),
    })
    const now = estimateToeicScore({
      totalAnswered,
      overallAccuracy: Math.round((totalCorrect / totalAnswered) * 100),
    })
    if (before.score !== null && now.score !== null) scoreDelta = now.score - before.score
  }

  return {
    stats,
    calendar: getPracticeCalendar(84),
    totalAnswered,
    totalCorrect,
    vocabCount: Object.values(vocabMap).filter((v) => v.level >= 2).length,
    streak: progress.streak,
    practicedDays: getPracticedDayCount(),
    wrongCountByCategory,
    chapterCountByCategory,
    scoreDelta,
    targetScore: getProfile().targetScore,
    weakVocab,
    weakVocabCount: weakVocabStats.length,
  }
}

export default function StatsPage() {
  const isDesktop = useIsDesktop()
  const [snap, setSnap] = useState<StatsSnapshot | null>(null)
  const [mobileAnalysisTab, setMobileAnalysisTab] = useState<'list' | 'radar'>('list')
  const [calendarWeeks, setCalendarWeeks] = useState<6 | 12 | null>(null)

  useEffect(() => {
    setSnap(buildSnapshot())
  }, [])

  if (!snap) return <StatsSkeleton />

  const activeWeeks: 6 | 12 = calendarWeeks ?? (isDesktop ? 12 : 6)
  const calendarDays = activeWeeks === 6 ? snap.calendar.slice(-42) : snap.calendar

  const overallAccuracy =
    snap.totalAnswered > 0 ? Math.round((snap.totalCorrect / snap.totalAnswered) * 100) : 0

  const scoreData = estimateToeicScore({
    totalAnswered: snap.totalAnswered,
    overallAccuracy,
    vocabMasteryRate:
      snap.vocabCount > 0 ? Math.min(100, Math.round((snap.vocabCount / 352) * 100)) : 0,
  })

  const statByCategory = new Map(snap.stats.map((s) => [s.categoryId, s]))
  const categories = getCategories()
  const axes: RadarAxis[] = categories.map((cat) => ({
    label: cat.shortTitle,
    value: statByCategory.get(cat.id)?.accuracyRate ?? 0,
  }))
  const thinCategories = categories.filter(
    (cat) => (statByCategory.get(cat.id)?.totalAnswered ?? 0) < MIN_PER_CATEGORY
  )

  const hasAnalysis = snap.totalAnswered >= MIN_TOTAL_FOR_ANALYSIS
  const gapToTarget = scoreData.score !== null ? snap.targetScore - scoreData.score : null
  const targetRatio =
    scoreData.score !== null && snap.targetScore > 0
      ? Math.min(100, Math.max(4, Math.round((scoreData.score / snap.targetScore) * 100)))
      : 0

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h1 className="text-[19px] font-bold text-[var(--tx)]">學習統計</h1>
          <p className="mt-0.5 text-xs text-[var(--mu)]">近 30 天學習軌跡與文法弱項診斷</p>
        </div>
        <span className="shrink-0 rounded-full border border-[var(--pr-ln)] bg-[var(--pr-sf)] px-2.5 py-1 text-xs font-semibold text-[var(--pr)]">
          連續 {snap.streak} 天
        </span>
      </div>

      {/* Row 1：分數 Hero 卡＋4 張等高 KPI 卡片 */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)] lg:items-stretch">
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-xs font-medium text-[var(--mu)]">預估 TOEIC 成績</span>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                <span className="font-display tabular-nums text-[var(--tx)]">
                  {scoreData.displayScore}
                </span>
                <span className="font-mono text-xs text-[var(--mu)]">/ 990</span>
                {snap.scoreDelta !== null && snap.scoreDelta !== 0 && (
                  <span className="rounded-md bg-[var(--pr-sf)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--pr)]">
                    {snap.scoreDelta > 0 ? '+' : ''}
                    {snap.scoreDelta} / 近 30 天
                  </span>
                )}
              </div>
            </div>
            {scoreData.score !== null ? (
              <span className="shrink-0 rounded-md border border-[var(--pr-ln)] bg-[var(--pr-sf)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr)]">
                {scoreData.certificateBadge}
              </span>
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--pr-sf)] text-[var(--pr)]">
                <Award className="h-5 w-5" />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between text-xs text-[var(--mu)]">
              <span>{scoreData.levelName}</span>
              <span>
                {gapToTarget !== null && gapToTarget > 0
                  ? `目標 ${snap.targetScore} · 差 ${gapToTarget} 分`
                  : gapToTarget !== null
                    ? `已達目標 ${snap.targetScore}`
                    : scoreData.description}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--sf2)]">
              <div
                className="h-full rounded-full bg-[var(--pr)] transition-[width] duration-300"
                style={{ width: `${targetRatio}%` }}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile icon={<Target className="h-4 w-4" />} label="總答題數" value={snap.totalAnswered} />
          <StatTile
            icon={<ListChecks className="h-4 w-4" />}
            label="整體正確率"
            value={`${overallAccuracy}%`}
            accent
          />
          <StatTile icon={<BookOpen className="h-4 w-4" />} label="已熟單字" value={snap.vocabCount} />
          <StatTile icon={<Flame className="h-4 w-4" />} label="連續練習" value={`${snap.streak} 天`} />
        </div>
      </div>

      {/* Row 2：六大文法掌握度（手機整合單卡分頁消除重複捲動；桌機 1:1 並排） */}
      {hasAnalysis ? (
        <>
          {/* 手機版分頁卡片 */}
          <section className="space-y-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4 sm:p-5 lg:hidden">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--tx)]">六大文法掌握度</h2>
              <div
                role="tablist"
                aria-label="文法診斷檢視"
                className="flex rounded-lg border border-[var(--ln)] bg-[var(--bg)] p-0.5"
              >
                {(
                  [
                    ['list', '弱項排行'],
                    ['radar', '雷達圖'],
                  ] as const
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={mobileAnalysisTab === tab}
                    onClick={() => setMobileAnalysisTab(tab)}
                    className={`min-h-[32px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                      mobileAnalysisTab === tab
                        ? 'bg-[var(--pr-sf)] text-[var(--pr)]'
                        : 'text-[var(--mu)] hover:text-[var(--tx)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {mobileAnalysisTab === 'list' ? (
              <WeaknessCards
                stats={snap.stats}
                wrongCountByCategory={snap.wrongCountByCategory}
                chapterCountByCategory={snap.chapterCountByCategory}
                from="stats"
              />
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-center py-2">
                  <RadarChart axes={axes} size={300} className="h-auto w-full max-w-[340px]" />
                </div>
                {thinCategories.length > 0 && (
                  <p className="text-center text-[11px] text-[var(--mu)]">
                    {thinCategories.map((c) => c.shortTitle).join('、')} 尚未滿 {MIN_PER_CATEGORY} 題，數值僅供參考
                  </p>
                )}
              </div>
            )}
          </section>

          {/* 桌機版 1:1 並排 */}
          <div className="hidden gap-5 lg:grid lg:grid-cols-2 lg:items-stretch">
            <section className="flex flex-col justify-between space-y-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-6">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-bold text-[var(--tx)]">文法能力雷達分析</h2>
                <span className="text-[11px] text-[var(--mu)]">6 大核心題型表現</span>
              </div>
              <div className="flex flex-1 items-center justify-center py-2">
                <RadarChart axes={axes} size={480} className="h-auto w-full max-w-[460px]" />
              </div>
              {thinCategories.length > 0 && (
                <p className="text-center text-[11px] text-[var(--mu)]">
                  {thinCategories.map((c) => c.shortTitle).join('、')} 尚未滿 {MIN_PER_CATEGORY} 題，數值僅供參考
                </p>
              )}
            </section>

            <section className="flex flex-col space-y-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-6">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-bold text-[var(--tx)]">最需加強的文法類別</h2>
                <span className="text-[11px] text-[var(--mu)]">依正確率排序 · 點擊加練</span>
              </div>
              <WeaknessCards
                stats={snap.stats}
                wrongCountByCategory={snap.wrongCountByCategory}
                chapterCountByCategory={snap.chapterCountByCategory}
                from="stats"
              />
            </section>
          </div>
        </>
      ) : (
        <section className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] px-6 py-10 text-center">
          <h2 className="text-base font-bold text-[var(--tx)]">
            再練 {MIN_TOTAL_FOR_ANALYSIS - snap.totalAnswered} 題就能看到弱項分析
          </h2>
          <p className="text-xs text-[var(--mu)]">
            目前已答 {snap.totalAnswered} 題 · 雷達圖需要每類至少 {MIN_PER_CATEGORY} 題
          </p>
          <div className="flex w-full max-w-[360px] flex-col gap-2.5 pt-2 sm:flex-row">
            <Link href="/practice/grammar?from=stats" className="flex-1">
              <Button variant="primary" className="w-full">
                開始文法練習
              </Button>
            </Link>
            <Button
              variant="outline"
              className="flex-1 border-[var(--pr-ln)] text-[var(--pr)] hover:bg-[var(--pr-sf)]"
              onClick={() => {
                seedDemoData()
                setSnap(buildSnapshot())
              }}
            >
              載入示範測試數據
            </Button>
          </div>
        </section>
      )}

      {/* Row 3：桌機 1.65:1 Bento 並排（練習日曆熱力圖 + 最該複習單字 Top 5） */}
      <div
        className={`grid gap-5 ${
          snap.weakVocab.length > 0 ? 'lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-stretch' : ''
        }`}
      >
        <section className="flex flex-col justify-between space-y-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--tx)]">練習日曆</h2>
              <p className="text-[11px] text-[var(--mu)]">
                近 {activeWeeks} 週 · 累計 {snap.practicedDays} 天有練習
              </p>
            </div>
            <div className="flex rounded-lg border border-[var(--ln)] bg-[var(--bg)] p-0.5">
              {([6, 12] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setCalendarWeeks(w)}
                  aria-pressed={activeWeeks === w}
                  className={`min-h-[30px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                    activeWeeks === w
                      ? 'bg-[var(--pr-sf)] text-[var(--pr)]'
                      : 'text-[var(--mu)] hover:text-[var(--tx)]'
                  }`}
                >
                  {w} 週
                </button>
              ))}
            </div>
          </div>
          <PracticeCalendar days={calendarDays} cellSize={activeWeeks === 6 ? 22 : 13} />
        </section>

        {snap.weakVocab.length > 0 && (
          <section className="flex flex-col justify-between space-y-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5">
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-bold text-[var(--tx)]">最該複習的單字</h2>
                <span className="text-[11px] text-[var(--mu)]">
                  共 {snap.weakVocabCount} 字待加強
                </span>
              </div>
              <ul className="space-y-2">
                {snap.weakVocab.map((v) => (
                  <li
                    key={v.vocabId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--ln)] bg-[var(--sf2)]/60 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2">
                        <span className="font-option text-sm font-bold text-[var(--tx)]">
                          {v.word}
                        </span>
                        <span className="rounded-md bg-[var(--pr-sf)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr)]">
                          {VOCAB_STATUS_LABELS[v.status]}
                        </span>
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[var(--mu)]">{v.meaning}</p>
                    </div>
                    <span className="shrink-0 text-right font-mono text-xs text-[var(--mu)]">
                      {v.wrongCount > 0 ? (
                        <span className="block font-bold text-[var(--tx)]">錯 {v.wrongCount} 次</span>
                      ) : (
                        <span className="block">{v.accuracyRate}%</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex gap-2 pt-1">
              <Link href="/practice/vocab?mode=weak&from=stats" className="flex-1">
                <Button variant="primary" className="min-h-[42px] text-xs">
                  複習這些字
                </Button>
              </Link>
              <Link href="/vocab-review" className="flex-1">
                <Button variant="outline" className="min-h-[42px] text-xs">
                  單字本 →
                </Button>
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

function StatTile({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode
  label: string
  value: React.ReactNode
  accent?: boolean
}) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4">
      <div className="flex items-center gap-1.5 text-xs text-[var(--mu)]">
        <span className="text-[var(--pr)]">{icon}</span>
        <span>{label}</span>
      </div>
      <div
        className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
          accent ? 'text-[var(--pr)]' : 'text-[var(--tx)]'
        }`}
      >
        {value}
      </div>
    </div>
  )
}

/** 設計 01：載入用骨架而非轉圈。 */
function StatsSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-5">
      <div className="h-6 w-24 rounded-md bg-[var(--sf2)]" />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,2fr)]">
        <div className="h-28 rounded-2xl bg-[var(--sf2)]" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[74px] rounded-2xl bg-[var(--sf2)]" />
          ))}
        </div>
      </div>
      <div className="h-72 rounded-2xl bg-[var(--sf2)]" />
    </div>
  )
}
