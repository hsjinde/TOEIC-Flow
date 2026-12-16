import React from 'react'
import Link from 'next/link'
import { Check, ChevronRight, RotateCcw } from 'lucide-react'
import { cn } from '../lib/utils'

interface DailyTaskCardProps {
  title: string
  /** 例如「10 個 · 約 4 分鐘」，已含時間，呼叫端不要再拼一次 */
  subtitle: string
  icon: React.ReactNode
  completed: boolean
  href: string
  /** 完成後顯示的成績，如「10/10 · 4 分」 */
  resultText?: string
  /** 桌機常駐的數字鍵提示（設計 11：數字鍵 1–3 可直接開啟） */
  shortcut?: string
  /** 是否為目前建議下一項（精準控制單一主色高亮焦點） */
  highlighted?: boolean
}

/**
 * 設計 01：未完成的焦點任務有主色邊框，已完成降對比但仍可點——完成後的動作是
 * 「重做」，不是變成死卡片。
 */
export const DailyTaskCard: React.FC<DailyTaskCardProps> = ({
  title,
  subtitle,
  icon,
  completed,
  href,
  resultText,
  shortcut,
  highlighted,
}) => {
  const isFocal = highlighted ?? !completed

  return (
    <Link
      href={href}
      className={cn(
        'group flex min-h-[68px] sm:min-h-[72px] items-center justify-between gap-3 overflow-hidden rounded-2xl border p-3.5 sm:p-4 transition-colors duration-200',
        completed
          ? 'border-[var(--ln)] bg-[var(--sf)] opacity-70 hover:border-[var(--ln2)] hover:opacity-100'
          : isFocal
            ? 'border-[var(--pr-ln)] bg-[var(--sf)] hover:bg-[var(--pr-sf)]'
            : 'border-[var(--ln)] bg-[var(--sf)] hover:border-[var(--pr-ln)] hover:bg-[var(--pr-sf)]'
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-3.5">
        <div
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors',
            completed
              ? 'bg-[var(--sf2)] text-[var(--mu)]'
              : isFocal
                ? 'bg-[var(--pr-sf)] text-[var(--pr)]'
                : 'bg-[var(--sf2)] text-[var(--tx)] group-hover:bg-[var(--pr-sf)] group-hover:text-[var(--pr)]'
          )}
        >
          {completed ? <Check className="h-4 w-4 sm:h-5 sm:w-5" /> : icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-[15px] font-semibold text-[var(--tx)]">{title}</h3>
            {completed && (
              <span className="shrink-0 rounded-md bg-[var(--sf2)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--mu)]">
                已完成
              </span>
            )}
            {!completed && highlighted && (
              <span className="shrink-0 rounded-md bg-[var(--pr-sf)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--pr)]">
                下一項
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-xs text-[var(--mu)]">
            {completed && resultText ? resultText : subtitle}
          </p>
        </div>
      </div>

      <span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-[var(--mu)]">
        {shortcut && (
          <kbd className="hidden rounded-md border border-[var(--ln)] bg-[var(--sf2)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--mu)] lg:inline-block">
            {shortcut}
          </kbd>
        )}
        {completed ? (
          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--ln)] bg-[var(--sf2)] px-2.5 py-1 text-xs font-medium text-[var(--mu)] group-hover:text-[var(--tx)]">
            <RotateCcw className="h-3 w-3" /> 重做
          </span>
        ) : (
          <ChevronRight
            className={cn(
              'h-4 w-4 sm:h-5 sm:w-5 transition-colors',
              isFocal ? 'text-[var(--pr)]' : 'text-[var(--fa)] group-hover:text-[var(--pr)]'
            )}
          />
        )}
      </span>
    </Link>
  )
}

