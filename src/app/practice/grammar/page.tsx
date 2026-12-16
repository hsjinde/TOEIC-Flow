'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ArrowLeft, Check, ChevronDown, ChevronUp, X } from 'lucide-react'
import type { Question } from '../../../../scripts/build-content/types'
import {
  getCategoryLabel,
  getChapterById,
  getChapterLabel,
  getDailyGrammarQuestions,
  getGrammarQuestionsByCategory,
  getGrammarQuestionsByChapter,
  getQuestionsByIds,
  getRandomGrammarQuestions,
  stripOrderPrefix,
} from '../../../lib/content'
import { getPathStageById, getStageQuestions } from '../../../lib/learning-path'
import { resolveOrigin, chapterHref } from '../../../lib/origin'
import {
  getWrongQuestionsMap,
  recordChapterPracticeRound,
  recordQuestionAnswer,
  recordTaskCompletion,
  type AnswerSource,
} from '../../../lib/storage'
import { Button } from '../../../components/ui/Button'
import { ExplanationCard } from '../../../components/ExplanationCard'
import { SummaryModal } from '../../../components/SummaryModal'
import { GraduationDots } from '../../../components/GraduationDots'
import { useScrollToTopOnChange } from '../../../lib/scroll'
import { cn } from '../../../lib/utils'

const DEFAULT_COUNT = 5

/** 學習路徑一站的綜合測驗題數，比單章 5 題多——整站混合抽才驗收得出來。 */
const STAGE_COUNT = 10

interface Session {
  questions: Question[]
  source: AnswerSource
  /** 只有每日任務模式才記「今日文法已完成」 */
  countsAsDailyTask: boolean
  title: string
  /** 只有從章節頁「練這章」進入的專屬回合才有值，用來判定章節達標。 */
  chapterId?: string
  /**
   * 這一回合是從哪裡開始的。返回鍵與結算頁都用它——先前兩處都寫死回首頁，
   * 從章節頁按「練這章」練完五題後會被丟到今日任務，原本在讀的那一章不見了。
   */
  backHref: string
  backLabel: string
}

const HOME_EXIT = { backHref: '/', backLabel: '今日任務' }

/** 原本的分支邏輯。題目來源、source、countsAsDailyTask 全部由它決定。 */
function buildBaseSession(params: URLSearchParams): Session {
  const mode = params.get('mode')
  const ids = params.get('ids')
  const category = params.get('category')
  const chapter = params.get('chapter')
  const stage = params.get('stage')

  if (mode === 'wrong' && ids) {
    const list = getQuestionsByIds(ids.split(',').filter(Boolean))
    return {
      questions: list,
      source: 'wrong',
      countsAsDailyTask: false,
      title: '錯題專攻',
      backHref: '/wrong-questions',
      backLabel: '錯題本',
    }
  }
  // 學習路徑的整站驗收：跨章混合抽，所以刻意不帶 chapterId——章節達標只認
  // 「練這章」那種單章回合，混合回合算進去會讓某一章憑一兩題就標成完成。
  if (stage) {
    const pathStage = getPathStageById(stage)
    if (pathStage) {
      return {
        questions: getStageQuestions(stage, STAGE_COUNT),
        source: 'grammar',
        countsAsDailyTask: false,
        title: `路徑驗收 · ${pathStage.title}`,
        backHref: '/path',
        backLabel: '學習路徑',
      }
    }
  }
  if (chapter) {
    const pool = getGrammarQuestionsByChapter(chapter)
    const meta = getChapterById(chapter)
    return {
      questions: [...pool].sort(() => 0.5 - Math.random()).slice(0, DEFAULT_COUNT),
      source: 'grammar',
      countsAsDailyTask: false,
      // 副標已經是章名，標題再放一次會變成同一行講兩遍。
      title: '章節練習',
      chapterId: chapter,
      backHref: chapterHref(chapter),
      backLabel: meta ? stripOrderPrefix(meta.title) : '章節內容',
    }
  }
  if (category) {
    return {
      questions: getGrammarQuestionsByCategory(category, DEFAULT_COUNT),
      source: 'grammar',
      countsAsDailyTask: false,
      title: `弱項加練 · ${getCategoryLabel(category)}`,
      ...HOME_EXIT,
    }
  }
  return {
    questions: getDailyGrammarQuestions(DEFAULT_COUNT),
    source: 'grammar',
    countsAsDailyTask: true,
    title: '文法練習',
    ...HOME_EXIT,
  }
}

/**
 * 出口覆寫層。base 決定「練什麼」，from 決定「練完回哪」——
 * 兩者不可以合成一個 if 鏈，見 lib/origin.ts 的註解。
 */
export function buildSession(params: URLSearchParams): Session {
  const base = buildBaseSession(params)
  const origin = resolveOrigin(params, { backHref: base.backHref, backLabel: base.backLabel })
  return { ...base, ...origin }
}

export default function GrammarPracticePageWrapper() {
  return (
    <Suspense fallback={<PracticeSkeleton />}>
      <GrammarPracticePage />
    </Suspense>
  )
}

function GrammarPracticePage() {
  const searchParams = useSearchParams()
  const [session, setSession] = useState<Session | null>(null)
  const [currentIndex, setCurrentIndex] = useState(0)
  /** blankIndex -> 選到的選項字母 */
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({})
  const [showExplanation, setShowExplanation] = useState(false)
  const [correctCount, setCorrectCount] = useState(0)
  const [results, setResults] = useState<(boolean | null)[]>([])
  const [justFiled, setJustFiled] = useState(false)
  const [isFinished, setIsFinished] = useState(false)

  /** 抽一組新題並把整回合歸零。掛載時跑一次，結算頁的「再練一輪」也用它。 */
  const start = useCallback(() => {
    const built = buildSession(new URLSearchParams(searchParams.toString()))
    setSession(built)
    setResults(new Array(built.questions.length).fill(null))
    setCurrentIndex(0)
    setSelectedAnswers({})
    setShowExplanation(false)
    setCorrectCount(0)
    setJustFiled(false)
    setIsFinished(false)
  }, [searchParams])

  useEffect(() => {
    start()
  }, [start])

  const questions = session?.questions ?? []
  const currentQ = questions[currentIndex]

  const isQuestionAnswered = currentQ
    ? currentQ.blanks.every((_, idx) => !!selectedAnswers[idx])
    : false

  const verdict: 'correct' | 'wrong' | null = useMemo(() => {
    if (!currentQ || !isQuestionAnswered) return null
    return currentQ.blanks.every((blank, idx) => selectedAnswers[idx] === blank.answer)
      ? 'correct'
      : 'wrong'
  }, [currentQ, isQuestionAnswered, selectedAnswers])

  // 詳解展開後整頁可以很長，「下一題」釘在拇指區——按下去若不回到頂端，
  // 下一題的題幹就落在視窗上方看不見的地方。
  useScrollToTopOnChange(`${currentIndex}|${isFinished}`)

  const handleNext = useCallback(() => {
    setJustFiled(false)
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((prev) => prev + 1)
      setSelectedAnswers({})
      setShowExplanation(false)
    } else {
      if (session?.countsAsDailyTask) recordTaskCompletion('grammar')
      if (session?.chapterId) {
        const correctInRound = results.filter(Boolean).length
        recordChapterPracticeRound(session.chapterId, correctInRound, questions.length)
      }
      setIsFinished(true)
    }
  }, [currentIndex, questions.length, session, results])

  const handleSelectOption = useCallback(
    (blankIndex: number, optionKey: string) => {
      if (selectedAnswers[blankIndex] || !currentQ || !session) return

      const nextAnswers = { ...selectedAnswers, [blankIndex]: optionKey }
      setSelectedAnswers(nextAnswers)

      const allDone = currentQ.blanks.every((_, idx) => !!nextAnswers[idx])
      if (!allDone) return

      const isAllCorrect = currentQ.blanks.every((blank, idx) => nextAnswers[idx] === blank.answer)
      const wasTracked = !!getWrongQuestionsMap()[currentQ.id]

      recordQuestionAnswer(currentQ.id, currentQ.categoryId, isAllCorrect, {
        selectedKey: nextAnswers[0],
        source: session.source,
      })

      setResults((prev) => {
        const next = [...prev]
        next[currentIndex] = isAllCorrect
        return next
      })

      if (isAllCorrect) {
        setCorrectCount((prev) => prev + 1)
      } else {
        // 設計 02：答錯才顯示「已加入錯題本」，本來就在本裡的不重複宣告。
        setJustFiled(!wasTracked)
      }
      // 判定後刻意不自動跳題、也不自動展開詳解：答對的人要來得及看到自己答對了，
      // 答錯的人要先自己想。前進一律由使用者按空白鍵或「下一題」觸發。
    },
    [selectedAnswers, currentQ, session, currentIndex]
  )

  // 設計 02/14：桌機 1/2/3/4 選答、空白鍵下一題。
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isFinished || !currentQ) return
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return

      const firstBlank = currentQ.blanks[0]
      if (['1', '2', '3', '4'].includes(e.key) && !selectedAnswers[0] && firstBlank) {
        const option = firstBlank.options[Number(e.key) - 1]
        if (option) handleSelectOption(0, option.key)
      } else if ((e.code === 'Space' || e.key === ' ') && isQuestionAnswered) {
        e.preventDefault()
        handleNext()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleSelectOption, handleNext, selectedAnswers, isQuestionAnswered, currentQ, isFinished])

  if (!session) return <PracticeSkeleton />

  if (session.questions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] px-6 py-14 text-center">
        <h2 className="text-base font-bold text-[var(--tx)]">這組沒有可練的題目</h2>
        <p className="text-xs text-[var(--mu)]">題目可能已從題庫移除，換一組再試。</p>
        <Link href={session.backHref} className="w-full max-w-[240px] pt-1">
          <Button variant="primary">返回{session.backLabel}</Button>
        </Link>
      </div>
    )
  }

  if (isFinished || !currentQ) {
    return (
      <SummaryModal
        correctCount={correctCount}
        totalCount={questions.length}
        title={`${session.title}完成`}
        backHref={session.backHref}
        backLabel={session.backLabel}
        onRetry={start}
      />
    )
  }

  const answeredCount = results.filter((r) => r !== null).length
  // 多空格題有兩組答案，只報第一格會讓「正解 (C)」在雙空格題上是錯的。
  const answerKeys = currentQ.blanks.map((b) => b.answer).join(' · ')
  const chosenKeys = currentQ.blanks.map((_, i) => selectedAnswers[i] ?? '—').join(' · ')

  return (
    <div className="flex flex-col gap-4">
      {/* 頂部：分類 · 章節 · 進度 */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href={session.backHref}
            aria-label={`返回${session.backLabel}`}
            title={`返回${session.backLabel}`}
            className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--mu)] hover:bg-[var(--sf2)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[var(--tx)]">{session.title}</p>
            <p className="truncate text-[11px] text-[var(--mu)]">
              {getChapterLabel(currentQ.chapterId)}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-mono text-sm font-bold tabular-nums text-[var(--tx)]">
            <span className="text-[var(--pr)]">{currentIndex + 1}</span>
            <span className="mx-1 text-[var(--fa)]">/</span>
            {questions.length}
          </p>
          <p className="text-[11px] text-[var(--mu)]">
            已答 {answeredCount} · 正確 {correctCount}
          </p>
        </div>
      </div>

      {/* 本回作答進度（設計 14） */}
      <div className="flex items-center gap-1.5">
        {results.map((r, i) => (
          <span
            key={i}
            aria-hidden
            className={cn(
              'h-1.5 flex-1 rounded-full transition-colors duration-200',
              r === null
                ? i === currentIndex
                  ? 'bg-[var(--pr)]'
                  : 'bg-[var(--sf2)]'
                : r
                  ? 'bg-[var(--ok)]'
                  : 'bg-[var(--bad)]'
            )}
          />
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] lg:items-start">
        {/* 左欄：題幹與選項 */}
        <div className="space-y-4">
          <div className="space-y-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--mu)]">
              <span className="rounded-md border border-[var(--ln)] bg-[var(--sf2)] px-2 py-0.5 font-medium">
                {currentQ.blanks.length > 1 ? `多空格 · ${currentQ.blanks.length} 題` : '文法練習 · 單選題'}
              </span>
              <span className="font-mono text-[var(--fa)]">
                Q.{String(currentIndex + 1).padStart(2, '0')}
              </span>
            </div>
            <p className="font-stem text-[var(--tx)]">{currentQ.stem}</p>
          </div>

          <div className="space-y-5">
            {currentQ.blanks.map((blank, blankIdx) => {
              const userChoice = selectedAnswers[blankIdx]
              const isBlankAnswered = !!userChoice

              return (
                <div key={blankIdx} className="space-y-2.5">
                  {blank.label && (
                    <div className="px-1 text-xs font-semibold text-[var(--pr)]">{blank.label}</div>
                  )}

                  <div className="grid gap-2.5">
                    {blank.options.map((opt, idx) => {
                      const isSelected = userChoice === opt.key
                      const isCorrect = opt.key === blank.answer

                      let variant: 'outline' | 'correct' | 'wrong' = 'outline'
                      if (isBlankAnswered) {
                        if (isCorrect) variant = 'correct'
                        else if (isSelected) variant = 'wrong'
                      }

                      return (
                        <Button
                          key={opt.key}
                          variant={variant}
                          onClick={() => handleSelectOption(blankIdx, opt.key)}
                          softDisabled={isBlankAnswered}
                          className={cn(
                            'justify-start gap-3 px-4 text-left font-option',
                            isBlankAnswered && !isCorrect && !isSelected && 'opacity-65'
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold',
                              isBlankAnswered && isCorrect
                                ? 'border-[var(--ok)] bg-[var(--ok-sf)] text-[var(--ok)]'
                                : isBlankAnswered && isSelected && !isCorrect
                                  ? 'border-[var(--bad)] bg-[var(--bad-sf)] text-[var(--bad)]'
                                  : 'border-[var(--ln)] bg-[var(--sf2)] text-[var(--mu)]'
                            )}
                          >
                            {opt.key}
                          </span>
                          <span className="flex-1">{opt.text}</span>

                          {isBlankAnswered && isCorrect && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--ok)] bg-[var(--ok-sf)] px-2 py-0.5 text-[11px] font-bold">
                              正解 <Check className="h-3.5 w-3.5" />
                            </span>
                          )}
                          {isBlankAnswered && isSelected && !isCorrect && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--bad)] bg-[var(--bad-sf)] px-2 py-0.5 text-[11px] font-bold">
                              你的答案 <X className="h-3.5 w-3.5" />
                            </span>
                          )}
                          {!isBlankAnswered && blankIdx === 0 && (
                            <kbd className="hidden rounded border border-[var(--ln)] bg-[var(--sf2)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--mu)] lg:inline">
                              {idx + 1}
                            </kbd>
                          )}
                        </Button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* 右欄：判定與詳解（桌機常駐，手機接在下方） */}
        <div className="space-y-3 lg:sticky lg:top-20">
          <p role="status" aria-live="polite" className="sr-only">
            {verdict === 'correct' && `答對，正解 ${answerKeys}`}
            {verdict === 'wrong' && `答錯，你選了 ${chosenKeys}，正解 ${answerKeys}`}
          </p>

          {verdict && (
            <div className="animate-fade-in space-y-3 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'rounded-md px-2.5 py-1 font-bold',
                      verdict === 'correct'
                        ? 'bg-[var(--ok-sf)] text-[var(--ok)]'
                        : 'bg-[var(--bad-sf)] text-[var(--bad)]'
                    )}
                  >
                    {verdict === 'correct' ? '答對' : '答錯'}
                  </span>
                  <span className="font-mono font-semibold text-[var(--tx)]">
                    正解 ({answerKeys})
                  </span>
                </div>
                {verdict === 'wrong' && (
                  <span className="flex items-center gap-1.5 text-[11px] text-[var(--mu)]">
                    {justFiled ? '已收入錯題本' : '已在錯題本'}
                    <GraduationDots consecutiveCorrect={0} className="text-xs" />
                  </span>
                )}
              </div>

              {currentQ.explanation && (
                <div className="space-y-2 border-t border-[var(--ln)] pt-3">
                  <p className="text-[13px] font-medium leading-relaxed text-[var(--tx)]">
                    {currentQ.explanation.grammarPoint ?? currentQ.explanation.title}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowExplanation(!showExplanation)}
                    aria-expanded={showExplanation}
                    className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--ln)] bg-[var(--sf2)] px-3.5 text-xs font-semibold text-[var(--mu)] transition-colors hover:border-[var(--pr-ln)] hover:text-[var(--tx)]"
                  >
                    <span className="truncate">
                      {showExplanation ? '收合完整詳解' : '展開完整詳解'} · {currentQ.explanation.title}
                    </span>
                    {showExplanation ? (
                      <ChevronUp className="h-4 w-4 shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0" />
                    )}
                  </button>
                  {showExplanation && (
                    <ExplanationCard explanation={currentQ.explanation} answerKey={answerKeys} />
                  )}
                </div>
              )}
            </div>
          )}

          {!isQuestionAnswered && (
            <div className="hidden space-y-2 rounded-2xl border border-dashed border-[var(--ln)] bg-[var(--sf)]/40 px-5 py-8 text-center lg:block">
              <p className="text-xs font-medium text-[var(--mu)]">
                作答後立即顯示判定與逐選項詳解
              </p>
              <p className="font-mono text-[11px] text-[var(--fa)]">
                數字鍵 1–4 選答 · Space 下一題
              </p>
            </div>
          )}

          {isQuestionAnswered && (
            <div className="sticky bottom-[var(--nav-h)] z-30 -mx-4 mt-1 border-t border-[var(--ln)] bg-[var(--bg)]/95 px-4 pb-3 pt-3 backdrop-blur-md lg:static lg:z-auto lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
              <Button variant="primary" onClick={handleNext}>
                {currentIndex + 1 < questions.length
                  ? `下一題 (${currentIndex + 2} / ${questions.length}) →`
                  : '看本回結果 →'}
                <kbd className="ml-1.5 hidden rounded border border-current/25 px-1.5 py-0.5 font-mono text-[10px] opacity-80 lg:inline">
                  Space
                </kbd>
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function PracticeSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-4">
      <div className="h-9 w-full rounded-md bg-[var(--sf2)]" />
      <div className="h-1.5 w-full rounded-full bg-[var(--sf2)]" />
      <div className="h-28 rounded-2xl bg-[var(--sf2)]" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-[52px] rounded-[10px] bg-[var(--sf2)]" />
      ))}
    </div>
  )
}
