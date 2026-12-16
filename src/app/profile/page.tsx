'use client'

import { useEffect, useMemo, useState } from 'react'
import { LogOut } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import {
  DEFAULT_PROFILE,
  getCategoryStats,
  getProfile,
  getVocabMasteryMap,
  saveProfile,
  type UserProfile,
} from '../../lib/storage'
import { estimateToeicScore } from '../../lib/toeicScore'
import { Button } from '../../components/ui/Button'
import { ThemeToggle } from '../../components/ThemeToggle'
import { cn } from '../../lib/utils'

const DAILY_GOALS = [10, 15, 25, 40]
const GOAL_BREAKDOWN: Record<number, string> = {
  10: '單字 10 個＋文法 3 題',
  15: '單字 10 個＋文法 5 題＋閱讀 1 篇',
  25: '單字 15 個＋文法 8 題＋閱讀 2 篇',
  40: '單字 20 個＋文法 12 題＋閱讀 3 篇',
}

const SECTIONS = [
  { id: 'identity', label: '個人資料' },
  { id: 'goal', label: '學習目標' },
  { id: 'reminder', label: '提醒與通知' },
] as const

function initialsOf(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return '—'
  return trimmed.length <= 2 ? trimmed : trimmed.slice(0, 2)
}

function daysUntil(dateStr: string): number | null {
  const target = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(target.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

export default function ProfilePage() {
  const { user, logout } = useAuth()
  const [saved, setSaved] = useState<UserProfile | null>(null)
  const [draft, setDraft] = useState<UserProfile | null>(null)
  const [estimated, setEstimated] = useState<number | null>(null)
  const [justSaved, setJustSaved] = useState(false)

  useEffect(() => {
    const stored = getProfile()
    const withNickname: UserProfile = {
      ...stored,
      nickname: stored.nickname || user?.nickname || '',
    }
    setSaved(withNickname)
    setDraft(withNickname)

    const stats = getCategoryStats()
    const total = stats.reduce((a, c) => a + c.totalAnswered, 0)
    const correct = stats.reduce((a, c) => a + c.correctCount, 0)
    const vocabCount = Object.values(getVocabMasteryMap()).filter((v) => v.level >= 2).length
    setEstimated(
      estimateToeicScore({
        totalAnswered: total,
        overallAccuracy: total > 0 ? Math.round((correct / total) * 100) : 0,
        vocabMasteryRate: vocabCount > 0 ? Math.min(100, Math.round((vocabCount / 352) * 100)) : 0,
      }).score
    )
  }, [user])

  const changedKeys = useMemo(() => {
    if (!saved || !draft) return []
    return (Object.keys(DEFAULT_PROFILE) as (keyof UserProfile)[]).filter(
      (key) => saved[key] !== draft[key]
    )
  }, [saved, draft])

  if (!draft || !saved) return <ProfileSkeleton />

  const set = <K extends keyof UserProfile>(key: K, value: UserProfile[K]) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev))
    setJustSaved(false)
  }

  const handleSave = () => {
    const nickname = draft.nickname.trim()
    if (nickname.length > 20) return
    const next = { ...draft, nickname }
    saveProfile(next)
    setSaved(next)
    setDraft(next)
    setJustSaved(true)
  }

  const gap = estimated !== null ? draft.targetScore - estimated : null
  // 約每週 +12 分是保守估計，只用來給一個有感的時間尺度。
  const weeksToTarget = gap !== null && gap > 0 ? Math.ceil(gap / 12) : null
  const examCountdown = draft.examDate ? daysUntil(draft.examDate) : null

  const hasUnsaved = changedKeys.length > 0

  return (
    <div className={cn('flex flex-col gap-5', (hasUnsaved || justSaved) && 'pb-24 lg:pb-20')}>
      <div className="flex items-center justify-between">
        <h1 className="text-[19px] font-bold text-[var(--tx)]">個人設定</h1>
        <div className="lg:hidden">
          <ThemeToggle />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[196px_minmax(0,1fr)] lg:items-start">
        {/* 桌機左側分頁導航 */}
        <nav
          className="hidden space-y-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4 lg:sticky lg:top-20 lg:block"
          aria-label="設定分頁"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--pr-ln)] bg-[var(--pr-sf)] text-sm font-bold text-[var(--pr)]">
              {initialsOf(draft.nickname || user?.email || '')}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-[var(--tx)]">
                {draft.nickname || '未命名'}
              </span>
              <span className="block truncate font-mono text-[11px] text-[var(--mu)]">
                {user?.email}
              </span>
            </span>
          </div>
          <ul className="space-y-1 border-t border-[var(--ln)] pt-3">
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="block rounded-lg px-3 py-2 text-[13px] font-medium text-[var(--mu)] transition-colors hover:bg-[var(--sf2)] hover:text-[var(--tx)]"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="border-t border-[var(--ln)] pt-3">
            <ThemeToggle />
          </div>
        </nav>

        {/* 右側設定區：首列兩卡等高並排，次列提醒與帳號橫跨全寬，徹底消除右下留白缺格 */}
        <div className="grid gap-4 lg:grid-cols-2 lg:items-stretch">
          {/* 身分 */}
          <section
            id="identity"
            className="flex flex-col justify-between space-y-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5"
          >
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-bold text-[var(--tx)]">個人資料</h2>
                <p className="mt-0.5 text-xs text-[var(--mu)]">
                  這些資訊只用於顯示與估分，不會公開。
                </p>
              </div>

              <div className="flex items-center gap-4">
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[var(--pr-ln)] bg-[var(--pr-sf)] text-lg font-bold text-[var(--pr)]">
                  {initialsOf(draft.nickname || user?.email || '')}
                </span>
                <p className="text-xs leading-relaxed text-[var(--mu)]">
                  頭像由暱稱前兩個字自動產生，資料已同步至雲端。
                </p>
              </div>

              <label className="block">
                <span className="flex items-baseline justify-between text-xs font-semibold text-[var(--mu)]">
                  暱稱
                  <span className={cn('font-mono', draft.nickname.length > 20 && 'font-bold text-[var(--tx)]')}>
                    {draft.nickname.length}/20
                  </span>
                </span>
                <input
                  type="text"
                  value={draft.nickname}
                  onChange={(e) => set('nickname', e.target.value)}
                  maxLength={40}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--ln)] bg-[var(--sf2)] px-3.5 py-2 text-sm text-[var(--tx)] focus:border-[var(--pr)]"
                />
                {draft.nickname.length > 20 && (
                  <span className="mt-1 block text-xs font-semibold text-[var(--tx)]">
                    暱稱最多 20 個字
                  </span>
                )}
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[var(--mu)]">電子信箱</span>
                <input
                  type="email"
                  value={user?.email ?? ''}
                  readOnly
                  className="mt-1.5 min-h-[44px] w-full cursor-not-allowed rounded-xl border border-[var(--ln)] bg-[var(--bg)] px-3.5 py-2 font-mono text-sm text-[var(--mu)]"
                />
                <span className="mt-1 block text-[11px] text-[var(--mu)]">
                  信箱為登入帳號，目前無法在應用內變更。
                </span>
              </label>
            </div>
          </section>

          {/* 學習目標 */}
          <section
            id="goal"
            className="flex flex-col justify-between space-y-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--tx)]">學習目標</h2>
              <span className="rounded-md border border-[var(--pr-ln)] bg-[var(--pr-sf)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr)]">
                目前預估 {estimated ?? '--'}
              </span>
            </div>

            <div className="rounded-xl border border-[var(--ln)] bg-[var(--sf2)]/60 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--mu)]">目標多益分數</span>
                <span className="font-mono text-3xl font-extrabold tabular-nums text-[var(--tx)]">
                  {draft.targetScore}
                  <span className="ml-1 font-sans text-xs font-normal text-[var(--mu)]">分</span>
                </span>
              </div>
              <input
                type="range"
                min={400}
                max={990}
                step={5}
                value={draft.targetScore}
                onChange={(e) => set('targetScore', Number(e.target.value))}
                aria-label="目標分數"
                className="mt-3 w-full accent-[var(--pr)]"
              />
              <div className="mt-1 flex justify-between font-mono text-[11px] text-[var(--mu)]">
                <span>400</span>
                <span>730 藍</span>
                <span>860 金</span>
                <span>990</span>
              </div>
              {gap !== null && (
                <p className="mt-2.5 text-xs text-[var(--mu)]">
                  {gap > 0
                    ? `距離目標還差 ${gap} 分${weeksToTarget ? ` · 依目前節奏約需 ${weeksToTarget} 週` : ''}`
                    : '目前已達成目標分數'}
                </p>
              )}
            </div>

            <div>
              <span className="text-xs font-semibold text-[var(--mu)]">每日練習承諾</span>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {DAILY_GOALS.map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => set('dailyGoalMinutes', minutes)}
                    aria-pressed={draft.dailyGoalMinutes === minutes}
                    className={cn(
                      'min-h-[44px] rounded-xl border text-xs font-semibold transition-colors sm:text-sm',
                      draft.dailyGoalMinutes === minutes
                        ? 'border-[var(--pr)] bg-[var(--pr-sf)] text-[var(--pr)]'
                        : 'border-[var(--ln)] bg-[var(--sf2)]/50 text-[var(--mu)] hover:text-[var(--tx)]'
                    )}
                  >
                    {minutes} 分
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-[var(--mu)]">
                {draft.dailyGoalMinutes} 分 ≒ {GOAL_BREAKDOWN[draft.dailyGoalMinutes] ?? '自訂組合'}
              </p>
            </div>

            <label className="block">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--mu)]">預定考試日</span>
                {examCountdown !== null && (
                  <span className="rounded-md border border-[var(--pr-ln)] bg-[var(--pr-sf)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr)]">
                    {examCountdown > 0
                      ? `距離考試還有 ${examCountdown} 天`
                      : examCountdown === 0
                        ? '就是今天'
                        : `已過 ${-examCountdown} 天`}
                  </span>
                )}
              </div>
              <input
                type="date"
                value={draft.examDate ?? ''}
                onChange={(e) => set('examDate', e.target.value || null)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--ln)] bg-[var(--sf2)] px-3.5 py-2 text-sm text-[var(--tx)] focus:border-[var(--pr)]"
              />
            </label>
          </section>

          {/* 提醒與帳號操作（橫跨兩欄，整合登出列無殘留空白） */}
          <section
            id="reminder"
            className="space-y-4 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5 lg:col-span-2"
          >
            <h2 className="text-sm font-bold text-[var(--tx)]">提醒與帳號</h2>

            <div className="grid gap-4 lg:grid-cols-2 lg:gap-x-8">
              <div className="space-y-4">
                <ToggleRow
                  label="每日練習提醒"
                  description={`尚未完成任務時於 ${draft.reminderTime} 提醒`}
                  checked={draft.reminderEnabled}
                  onChange={(v) => set('reminderEnabled', v)}
                />

                <label className="flex items-center justify-between gap-4">
                  <span className="text-sm text-[var(--tx)]">提醒時間</span>
                  <input
                    type="time"
                    value={draft.reminderTime}
                    disabled={!draft.reminderEnabled}
                    onChange={(e) => set('reminderTime', e.target.value)}
                    className="min-h-[40px] rounded-xl border border-[var(--ln)] bg-[var(--sf2)] px-3 py-1.5 font-mono text-sm text-[var(--tx)] focus:border-[var(--pr)] disabled:opacity-50"
                  />
                </label>
              </div>

              <div className="space-y-4">
                <ToggleRow
                  label="連續天數保護"
                  description="每月一次，忘記練習不中斷"
                  checked={draft.streakShield}
                  onChange={(v) => set('streakShield', v)}
                />

                <ToggleRow
                  label="每週成績報告"
                  description="週日晚間整理弱項摘要"
                  checked={draft.weeklyReport}
                  onChange={(v) => set('weeklyReport', v)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-[var(--ln)] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] leading-relaxed text-[var(--mu)]">
                提醒設定會同步到雲端帳號；實際推播需授權瀏覽器通知權限。
              </p>
              <button
                type="button"
                onClick={() => logout()}
                className="flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--ln)] bg-[var(--sf2)] px-4 text-xs font-semibold text-[var(--mu)] transition-colors hover:border-[var(--ln2)] hover:text-[var(--tx)]"
              >
                <LogOut className="h-4 w-4" /> 登出帳號
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* 上下文浮動儲存列：僅在有未儲存變更或剛儲存時顯示，平時不干擾視覺 */}
      {(hasUnsaved || justSaved) && (
        <div className="fixed bottom-[calc(var(--nav-h)+0.5rem)] left-0 right-0 z-30 mx-auto max-w-md animate-fade-in px-4 md:max-w-3xl lg:max-w-[780px]">
          <div className="flex items-center gap-3 rounded-2xl border border-[var(--pr-ln)] bg-[var(--sf)] p-3 shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
            <span className="flex-1 text-xs font-medium text-[var(--tx)]">
              {hasUnsaved ? `有 ${changedKeys.length} 項未儲存變更` : '設定已儲存'}
            </span>
            {hasUnsaved && (
              <>
                <button
                  type="button"
                  onClick={() => setDraft(saved)}
                  className="min-h-[38px] rounded-lg border border-[var(--ln)] px-3 text-xs font-semibold text-[var(--mu)] hover:text-[var(--tx)]"
                >
                  取消
                </button>
                <Button
                  variant="primary"
                  onClick={handleSave}
                  disabled={draft.nickname.trim().length > 20}
                  className="min-h-[38px] w-auto px-5 text-xs"
                >
                  儲存變更
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-4 cursor-pointer">
      <span className="min-w-0">
        <span className="block text-sm text-[var(--tx)]">{label}</span>
        <span className="block text-xs text-[var(--mu)]">{description}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-200',
          checked ? 'border-[var(--pr)] bg-[var(--pr)]' : 'border-[var(--ln2)] bg-[var(--sf2)]'
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-4.5 w-4.5 rounded-full transition-all duration-200',
            checked ? 'left-[22px] bg-[var(--pr-tx)]' : 'left-0.5 bg-[var(--mu)]'
          )}
          style={{ height: 18, width: 18 }}
        />
      </button>
    </label>
  )
}

function ProfileSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-5">
      <div className="h-8 w-32 rounded-md bg-[var(--sf2)]" />
      <div className="h-64 rounded-2xl bg-[var(--sf2)]" />
      <div className="h-72 rounded-2xl bg-[var(--sf2)]" />
    </div>
  )
}
