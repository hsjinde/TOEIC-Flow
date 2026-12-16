'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { BookOpen, Check, ChevronDown, ChevronUp, X } from 'lucide-react'
import type { ReadingPassage } from '../../scripts/build-content/types'
import { recordQuestionAnswer } from '../lib/storage'
import { resolveStem } from '../lib/stem'
import { Button } from './ui/Button'
import { ExplanationCard } from './ExplanationCard'
import { GlossaryText } from './GlossaryText'
import { useScrollToTopOnChange } from '../lib/scroll'
import { cn } from '../lib/utils'

interface ReadingPassageViewProps {
  passage: ReadingPassage
  onComplete: (correctCount: number) => void
}

export const ReadingPassageView: React.FC<ReadingPassageViewProps> = ({ passage, onComplete }) => {
  const [activeTab, setActiveTab] = useState<'passage' | 'questions'>(
    passage.passage ? 'passage' : 'questions'
  )
  const [currentQIndex, setCurrentQIndex] = useState(0)
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({})
  const [showExplanation, setShowExplanation] = useState(false)
  const [showQuickPassage, setShowQuickPassage] = useState(false)
  const [correctCount, setCorrectCount] = useState(0)
  const [glossaryCount, setGlossaryCount] = useState(0)

  const currentQ = passage.questions[currentQIndex]
  const currentBlank = currentQ?.blanks[0]
  const selectedKey = currentQ ? selectedAnswers[currentQ.id] : undefined

  const handleSelectOption = useCallback(
    (optionKey: string) => {
      if (!currentQ || !currentBlank || selectedAnswers[currentQ.id]) return
      setSelectedAnswers((prev) => ({ ...prev, [currentQ.id]: optionKey }))

      const isCorrect = optionKey === currentBlank.answer
      recordQuestionAnswer(currentQ.id, currentQ.categoryId, isCorrect, {
        selectedKey: optionKey,
        source: 'reading',
      })

      if (isCorrect) setCorrectCount((c) => c + 1)
    },
    [currentQ, currentBlank, selectedAnswers]
  )

  const handleNextQuestion = useCallback(() => {
    if (currentQIndex + 1 < passage.questions.length) {
      setCurrentQIndex((prev) => prev + 1)
      setShowExplanation(false)
      setShowQuickPassage(false)
      setActiveTab('questions')
    } else {
      onComplete(correctCount)
    }
  }, [currentQIndex, passage.questions.length, onComplete, correctCount])

  // 詳解展開後「下一題」在很下面，換題與切頁籤都要把新內容帶回視窗頂端。
  useScrollToTopOnChange(`${currentQIndex}|${activeTab}`)

  // 設計 13：鍵盤 1–4 選答、空白鍵下一題。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (!currentQ || !currentBlank) return

      if (['1', '2', '3', '4'].includes(e.key) && !selectedAnswers[currentQ.id]) {
        const option = currentBlank.options[Number(e.key) - 1]
        if (option) handleSelectOption(option.key)
      } else if ((e.code === 'Space' || e.key === ' ') && selectedAnswers[currentQ.id]) {
        e.preventDefault()
        handleNextQuestion()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [currentQ, currentBlank, selectedAnswers, handleSelectOption, handleNextQuestion])

  const passageBox = passage.passage ? (
    <div className="flex max-h-[58dvh] flex-col overflow-hidden rounded-2xl border border-[var(--ln)] bg-[var(--sf)] lg:max-h-[calc(100dvh-13rem)]">
      {passage.title && (
        <h3 className="shrink-0 border-b border-[var(--ln)] bg-[var(--sf2)]/50 px-5 py-3 text-xs font-bold tracking-wider text-[var(--mu)]">
          {passage.title}
        </h3>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <GlossaryText text={passage.passage} onGlossaryCount={setGlossaryCount} />
      </div>
      <p className="shrink-0 border-t border-[var(--ln)] px-5 py-2.5 text-[11px] text-[var(--mu)]">
        點擊虛線單字看簡明釋義 · 本篇難字 {glossaryCount} 個
      </p>
    </div>
  ) : null

  const questionBox =
    currentQ && currentBlank ? (
      <div className="space-y-4">
        {/* 手機題組頁可收合快速對照原文，避免頻繁切頁 */}
        {passage.passage && (
          <div className="rounded-2xl border border-[var(--ln)] bg-[var(--sf)] lg:hidden">
            <button
              type="button"
              onClick={() => setShowQuickPassage((v) => !v)}
              aria-expanded={showQuickPassage}
              className="flex min-h-[44px] w-full items-center justify-between px-4 text-xs font-medium text-[var(--mu)] hover:text-[var(--tx)]"
            >
              <span className="flex items-center gap-2">
                <BookOpen className="h-3.5 w-3.5 text-[var(--pr)]" />
                {showQuickPassage ? '收合原文對照' : '快速對照原文'}
              </span>
              {showQuickPassage ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            {showQuickPassage && (
              <div className="max-h-[32dvh] overflow-y-auto border-t border-[var(--ln)] px-4 py-3 text-xs">
                <GlossaryText text={passage.passage} />
              </div>
            )}
          </div>
        )}

        <div className="space-y-2.5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5">
          <div className="flex items-center justify-between text-xs">
            <span className="rounded-md border border-[var(--pr-ln)] bg-[var(--pr-sf)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--pr)]">
              第 {currentQ.number} 題
            </span>
            <span className="font-mono text-[var(--mu)]">
              {currentQIndex + 1} / {passage.questions.length}
            </span>
          </div>
          <p className="font-stem text-[var(--tx)]">
            {resolveStem(currentQ.stem, currentQ.number, passage.passage)}
          </p>
        </div>

        <div className="grid gap-2.5">
          {currentBlank.options.map((opt, idx) => {
            const isSelected = selectedKey === opt.key
            const isCorrect = opt.key === currentBlank.answer

            let variant: 'outline' | 'correct' | 'wrong' = 'outline'
            if (selectedKey) {
              if (isCorrect) variant = 'correct'
              else if (isSelected) variant = 'wrong'
            }

            return (
              <Button
                key={opt.key}
                variant={variant}
                onClick={() => handleSelectOption(opt.key)}
                softDisabled={!!selectedKey}
                className={cn(
                  'justify-start gap-3 px-4 text-left font-option',
                  selectedKey && !isCorrect && !isSelected && 'opacity-65'
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold',
                    selectedKey && isCorrect
                      ? 'border-[var(--ok)] bg-[var(--ok-sf)] text-[var(--ok)]'
                      : selectedKey && isSelected && !isCorrect
                        ? 'border-[var(--bad)] bg-[var(--bad-sf)] text-[var(--bad)]'
                        : 'border-[var(--ln)] bg-[var(--sf2)] text-[var(--mu)]'
                  )}
                >
                  {opt.key}
                </span>
                <span className="flex-1">{opt.text}</span>
                {selectedKey && isCorrect && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--ok)] bg-[var(--ok-sf)] px-2 py-0.5 text-[11px] font-bold">
                    正解 <Check className="h-3.5 w-3.5" />
                  </span>
                )}
                {selectedKey && isSelected && !isCorrect && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--bad)] bg-[var(--bad-sf)] px-2 py-0.5 text-[11px] font-bold">
                    你的答案 <X className="h-3.5 w-3.5" />
                  </span>
                )}
                {!selectedKey && (
                  <kbd className="hidden rounded border border-[var(--ln)] bg-[var(--sf2)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--mu)] lg:inline">
                    {idx + 1}
                  </kbd>
                )}
              </Button>
            )
          })}
        </div>

        <p role="status" aria-live="polite" className="sr-only">
          {selectedKey &&
            (selectedKey === currentBlank.answer
              ? `答對，正解 ${currentBlank.answer}`
              : `答錯，你選了 ${selectedKey}，正解 ${currentBlank.answer}`)}
        </p>

        {selectedKey && currentQ.explanation && (
          <div className="animate-fade-in space-y-2.5 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4">
            <p className="text-[13px] leading-relaxed text-[var(--tx)]">
              <span className="mr-1.5 font-mono font-semibold">正解 ({currentBlank.answer})</span>
              <span className="text-[var(--mu)]">—</span>{' '}
              {currentQ.explanation.grammarPoint ?? currentQ.explanation.title}
            </p>
            <button
              type="button"
              onClick={() => setShowExplanation(!showExplanation)}
              aria-expanded={showExplanation}
              className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--ln)] bg-[var(--sf2)] px-3.5 text-xs font-semibold text-[var(--mu)] hover:border-[var(--pr-ln)] hover:text-[var(--tx)]"
            >
              <span className="truncate">
                {showExplanation ? '收合詳解' : '展開完整詳解'} · {currentQ.explanation.title}
              </span>
              {showExplanation ? (
                <ChevronUp className="h-4 w-4 shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0" />
              )}
            </button>
            {showExplanation && (
              <ExplanationCard explanation={currentQ.explanation} answerKey={currentBlank.answer} />
            )}
          </div>
        )}

        {selectedKey && (
          <div className="sticky bottom-[var(--nav-h)] z-30 -mx-4 border-t border-[var(--ln)] bg-[var(--bg)]/95 px-4 pb-3 pt-3 backdrop-blur-md lg:static lg:z-auto lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
            <Button variant="primary" onClick={handleNextQuestion}>
              {currentQIndex + 1 < passage.questions.length
                ? `下一題 (${currentQIndex + 2} / ${passage.questions.length}) →`
                : '完成閱讀練習 →'}
              <kbd className="ml-1.5 hidden rounded border border-current/25 px-1.5 py-0.5 font-mono text-[10px] opacity-80 lg:inline">
                Space
              </kbd>
            </Button>
          </div>
        )}

        <p className="hidden font-mono text-[11px] text-[var(--fa)] lg:block">
          數字鍵 1–4 選答 · Space 下一題
        </p>
      </div>
    ) : null

  return (
    <div className="w-full space-y-4">
      {/* 與文法/單字頁一致的分段進度條 */}
      <div className="flex items-center gap-1.5">
        {passage.questions.map((q, i) => {
          const picked = selectedAnswers[q.id]
          const isOk = picked && picked === q.blanks[0]?.answer
          return (
            <span
              key={q.id}
              aria-hidden
              className={cn(
                'h-1.5 flex-1 rounded-full transition-colors duration-200',
                !picked
                  ? i === currentQIndex
                    ? 'bg-[var(--pr)]'
                    : 'bg-[var(--sf2)]'
                  : isOk
                    ? 'bg-[var(--ok)]'
                    : 'bg-[var(--bad)]'
              )}
            />
          )
        })}
      </div>

      {/* 手機：文章／題組雙頁籤 */}
      {passageBox && (
        <div
          role="tablist"
          aria-label="閱讀檢視"
          className="flex rounded-xl border border-[var(--ln)] bg-[var(--sf)] p-1 lg:hidden"
        >
          <button
            role="tab"
            id="reading-tab-passage"
            aria-selected={activeTab === 'passage'}
            aria-controls="reading-tabpanel"
            onClick={() => setActiveTab('passage')}
            className={cn(
              'min-h-[44px] flex-1 rounded-lg text-xs font-semibold transition-colors',
              activeTab === 'passage'
                ? 'bg-[var(--pr-sf)] text-[var(--pr)]'
                : 'text-[var(--mu)] hover:text-[var(--tx)]'
            )}
          >
            文章
          </button>
          <button
            role="tab"
            id="reading-tab-questions"
            aria-selected={activeTab === 'questions'}
            aria-controls="reading-tabpanel"
            onClick={() => setActiveTab('questions')}
            className={cn(
              'min-h-[44px] flex-1 rounded-lg text-xs font-semibold transition-colors',
              activeTab === 'questions'
                ? 'bg-[var(--pr-sf)] text-[var(--pr)]'
                : 'text-[var(--mu)] hover:text-[var(--tx)]'
            )}
          >
            題組 ({currentQIndex + 1}/{passage.questions.length})
          </button>
        </div>
      )}

      <div
        id="reading-tabpanel"
        role={passageBox ? 'tabpanel' : undefined}
        aria-labelledby={passageBox ? `reading-tab-${activeTab}` : undefined}
        className="lg:hidden"
      >
        {activeTab === 'passage' && passageBox ? (
          <div className="space-y-3">
            {passageBox}
            <Button variant="primary" onClick={() => setActiveTab('questions')}>
              前往作答 ({passage.questions.length} 題) →
            </Button>
          </div>
        ) : (
          questionBox
        )}
      </div>

      {/* 桌機：左右分欄，文章區獨立滾動（對齊 Stitch 閱讀桌面版） */}
      <div
        className={cn(
          'hidden items-start gap-6 lg:grid',
          passageBox ? 'lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]' : 'lg:grid-cols-1'
        )}
      >
        {passageBox}
        {questionBox}
      </div>
    </div>
  )
}
