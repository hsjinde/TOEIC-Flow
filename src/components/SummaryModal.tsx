import React from 'react'
import Link from 'next/link'
import { Check, RotateCcw } from 'lucide-react'
import { Button } from './ui/Button'

interface SummaryModalProps {
  correctCount: number
  totalCount: number
  title?: string
  /** 有錯題時給一個直接去複習的入口 */
  wrongCount?: number
  /**
   * 回到「開始這一回合的地方」。預設今日任務，但從章節頁或學習路徑進來的回合要回得去
   * 原本那一頁——練完五題被丟回首頁，等於每次練習都把使用者從閱讀脈絡裡踢出來。
   */
  backHref?: string
  backLabel?: string
  /** 有值就顯示「再練一輪」，就地重抽，不必先回上一頁再點一次。 */
  onRetry?: () => void
  /** 可選：顯示額外狀態說明（如「達標 ≥80%」或「今日任務已紀錄」） */
  statusNote?: string
}

/**
 * 設計 01：安靜的完成感——勾號、一行結語，不放彩帶或大型動畫。
 */
export const SummaryModal: React.FC<SummaryModalProps> = ({
  correctCount,
  totalCount,
  title = '文法練習完成',
  wrongCount,
  backHref = '/',
  backLabel = '今日任務',
  onRetry,
  statusNote,
}) => {
  const percentage = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0
  const missed = wrongCount ?? totalCount - correctCount
  const achieved = totalCount > 0 && percentage >= 80

  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] px-6 py-10 text-center">
      {/* 完成是進度，不是判定。綠色只屬於「這一題你答對了」。 */}
      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--pr-ln)] bg-[var(--pr-sf)] text-[var(--pr)]">
        <Check className="h-7 w-7" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-[19px] font-bold text-[var(--tx)]">{title}</h2>
        <div className="flex items-baseline justify-center gap-2 font-mono">
          <span className="text-3xl font-bold tabular-nums text-[var(--tx)]">{percentage}%</span>
          <span className="text-xs font-medium text-[var(--mu)]">
            {correctCount} / {totalCount} 題答對
          </span>
        </div>
        {(statusNote || achieved) && (
          <p className="inline-flex items-center rounded-md border border-[var(--pr-ln)] bg-[var(--pr-sf)] px-2.5 py-0.5 text-xs font-semibold text-[var(--pr)]">
            {statusNote ?? '本回已達 80% 掌握標準'}
          </p>
        )}
      </div>

      <div className="flex w-full max-w-[300px] flex-col gap-2.5 pt-1">
        {onRetry ? (
          <>
            <Button variant="primary" onClick={onRetry}>
              <RotateCcw className="h-4 w-4" /> 再練一輪
            </Button>
            <Link href={backHref}>
              <Button variant="outline">返回{backLabel}</Button>
            </Link>
          </>
        ) : (
          <Link href={backHref}>
            <Button variant="primary">返回{backLabel}</Button>
          </Link>
        )}
        {missed > 0 && (
          <Link href="/wrong-questions">
            <Button variant="secondary" className="text-xs">
              這回錯了 {missed} 題 · 前往錯題本
            </Button>
          </Link>
        )}
      </div>
    </div>
  )
}
