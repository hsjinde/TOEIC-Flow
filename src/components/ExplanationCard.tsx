import React from 'react'
import { Bookmark, Lightbulb } from 'lucide-react'
import type { Explanation } from '../../scripts/build-content/types'
import { MarkdownRenderer } from './MarkdownRenderer'
import { cn } from '../lib/utils'

interface ExplanationCardProps {
  explanation: Explanation
  /** 正解字母，設計 14 的右欄第一行就是「正解 (C)」 */
  answerKey?: string
  className?: string
}

/**
 * 設計 14：正解 → 逐選項分析 → 相關文法點 → 相似題型提醒。
 */
export const ExplanationCard: React.FC<ExplanationCardProps> = ({
  explanation,
  answerKey,
  className,
}) => {
  return (
    <div
      className={cn(
        'animate-fade-in space-y-3.5 rounded-2xl border border-[var(--ln)] bg-[var(--sf2)] p-4 text-sm',
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {answerKey && (
          <span className="rounded-md border border-[var(--ok)] bg-[var(--ok-sf)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--ok)]">
            正解 ({answerKey})
          </span>
        )}
        <span className="text-[13px] font-bold text-[var(--tx)]">{explanation.title}</span>
      </div>

      <MarkdownRenderer content={explanation.analysis} className="text-[13.5px] leading-[1.8]" />

      {explanation.grammarPoint && (
        <div className="flex items-start gap-2 rounded-xl border border-[var(--pr-ln)] bg-[var(--pr-sf)] px-3 py-2.5 text-xs leading-relaxed text-[var(--pr)]">
          <Bookmark className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div>
            <span className="font-bold">相關文法點：</span>
            <span>{explanation.grammarPoint}</span>
          </div>
        </div>
      )}

      {explanation.similarNote && (
        <div className="flex items-start gap-2 rounded-xl border border-[var(--ln)] bg-[var(--sf)] px-3 py-2.5 text-xs leading-relaxed text-[var(--mu)]">
          <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--pr)]" />
          <div>
            <span className="font-bold text-[var(--tx)]">相似題型提醒：</span>
            <span>{explanation.similarNote}</span>
          </div>
        </div>
      )}
    </div>
  )
}
