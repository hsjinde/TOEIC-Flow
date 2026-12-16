'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { RotateCw, Volume2 } from 'lucide-react'
import type { VocabItem } from '../../scripts/build-content/types'
import { getSrsIntervalLabel } from '../lib/storage'
import { speakWord } from '../lib/speech'
import { Button } from './ui/Button'
import { EmphasisText } from './EmphasisText'
import { MasteryDots } from './MasteryDots'

interface VocabFlashcardProps {
  item: VocabItem
  /** level 1=不會 2=有點難 3=記得（見 storage.updateVocabMastery） */
  onGrade: (level: number) => void
  currentLevel: number
}

const GRADES = [
  { level: 1, label: '不會', shortcut: '1' },
  { level: 2, label: '有點難', shortcut: '2' },
  { level: 3, label: '記得', shortcut: '3' },
] as const

export const VocabFlashcard: React.FC<VocabFlashcardProps> = ({
  item,
  onGrade,
  currentLevel,
}) => {
  const [isFlipped, setIsFlipped] = useState(false)

  // 換字時一律回到英文正面，否則會直接看到答案。
  useEffect(() => {
    setIsFlipped(false)
  }, [item.id])

  // 桌機鍵盤操作：Space 翻面、1/2/3 自評，與測驗模式體驗一致。
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select')) return
      if (e.code === 'Space') {
        // Space 是按鈕的原生啟動鍵：焦點在自評鈕、喇叭或模式頁籤上時要留給它們，否則
        // 鍵盤使用者按不下去。卡片本身也是 button，聚焦時由原生 click 翻面。
        if (target?.closest('button, a')) return
        e.preventDefault()
        if (!e.repeat) setIsFlipped((v) => !v)
        return
      }
      if (isFlipped && !e.repeat && (e.key === '1' || e.key === '2' || e.key === '3')) {
        e.preventDefault()
        onGrade(Number(e.key))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isFlipped, onGrade])

  const playSpeech = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      speakWord(item.word)
    },
    [item.word]
  )

  return (
    <div className="flex w-full flex-1 flex-col gap-4">
      {/*
        翻面按鈕鋪滿整張卡，內容層 pointer-events-none 讓點擊穿透下去；喇叭再單獨
        把指標事件收回來。這樣整張卡仍然可點，但喇叭不再是巢狀在 button 裡的
        span[role=button]——HTML 不允許互動元素巢狀，AT 的可及性樹也會壞掉。
      */}
      <div className="relative flex min-h-[300px] w-full flex-1 rounded-2xl border border-[var(--ln)] bg-[var(--sf)] transition-colors duration-200 hover:border-[var(--pr-ln)] lg:flex-none">
        <button
          type="button"
          onClick={() => setIsFlipped((v) => !v)}
          aria-label={isFlipped ? '翻回英文面' : '翻到中文釋義'}
          aria-pressed={isFlipped}
          className="absolute inset-0 h-full w-full rounded-2xl"
        />
        <div className="pointer-events-none relative flex w-full flex-1 flex-col justify-between gap-5 p-5 sm:p-6">
          <div className="flex w-full items-center justify-between gap-2 text-xs text-[var(--mu)]">
            <div className="flex items-center gap-3">
              <span className="rounded-md border border-[var(--ln)] bg-[var(--sf2)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--tx)]">
                {item.pos}
              </span>
              <span className="flex items-center gap-1.5" aria-label={`熟悉度 ${currentLevel} / 3`}>
                <MasteryDots level={currentLevel} />
              </span>
            </div>
            <button
              type="button"
              onClick={playSpeech}
              title="朗讀發音"
              aria-label={`朗讀 ${item.word}`}
              className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--ln)] bg-[var(--sf2)] text-[var(--pr)] transition-colors hover:border-[var(--pr-ln)] hover:bg-[var(--pr-sf)]"
            >
              <Volume2 className="h-5 w-5" />
            </button>
          </div>

          {!isFlipped ? (
            <div className="my-auto space-y-3 py-6 text-center">
              <h2 className="font-display break-words text-[var(--tx)]">{item.word}</h2>
              <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--mu)]">
                <RotateCw className="h-3.5 w-3.5" />
                <span>點擊卡片看中文釋義</span>
                <kbd className="hidden rounded border border-[var(--ln)] bg-[var(--sf2)] px-1.5 py-0.5 font-mono text-[10px] lg:inline-block">
                  Space
                </kbd>
              </p>
            </div>
          ) : (
            <div className="my-auto animate-fade-in space-y-4 text-left">
              <div className="space-y-1">
                <h2 className="font-display break-words text-[var(--tx)]">{item.word}</h2>
              </div>
              <div className="border-t border-[var(--ln)] pt-4">
                <p className="text-[11px] font-medium text-[var(--mu)]">中文釋義</p>
                <h3 className="mt-1 text-[19px] font-bold leading-snug text-[var(--tx)]">
                  {item.meaning}
                </h3>
              </div>
              {item.example && (
                <div className="space-y-1.5 rounded-xl border border-[var(--ln)] bg-[var(--sf2)] p-4">
                  <p className="text-[15px] leading-relaxed text-[var(--tx)]">
                    <EmphasisText text={item.example} />
                  </p>
                  {item.exampleZh && (
                    <p className="text-[13px] leading-relaxed text-[var(--mu)]">
                      {item.exampleZh}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex w-full items-center justify-between text-[11px] text-[var(--mu)]">
            <span>{isFlipped ? '自評結果將排程下次複習間隔' : '翻面後可依熟悉度自評'}</span>
            <span className="hidden font-mono lg:inline">
              {isFlipped ? '1 不會 · 2 有點難 · 3 記得' : 'Space 翻面'}
            </span>
          </div>
        </div>
      </div>

      {/*
        自評是使用者對自己的評估，不是系統判定，所以不能用綠／紅。
        三檔的差異由文字與間隔標籤承載，「記得」以實心主色凸顯前進動作。
      */}
      {isFlipped && (
        <div className="animate-fade-in space-y-2">
          <p className="text-center text-xs text-[var(--mu)]">你記得這個單字嗎？</p>
          <div className="grid grid-cols-3 gap-2.5">
            {GRADES.map((grade) => (
              <Button
                key={grade.level}
                variant={grade.level === 3 ? 'primary' : 'secondary'}
                onClick={() => onGrade(grade.level)}
                className="min-h-[60px] flex-col gap-0.5 py-2.5 text-xs"
              >
                <span className="flex items-center gap-1.5 font-bold">
                  <span>{grade.label}</span>
                  <kbd
                    className={
                      grade.level === 3
                        ? 'hidden rounded border border-current/25 px-1 text-[10px] font-mono opacity-80 lg:inline'
                        : 'hidden rounded border border-[var(--ln)] bg-[var(--sf)] px-1 text-[10px] font-mono text-[var(--mu)] lg:inline'
                    }
                  >
                    {grade.shortcut}
                  </kbd>
                </span>
                <span className="text-[11px] font-normal opacity-80">
                  {getSrsIntervalLabel(grade.level)}
                </span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
