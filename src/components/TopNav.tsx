'use client'

import React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Image from 'next/image'
import { User as UserIcon } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { ThemeToggle } from './ThemeToggle'
import { cn } from '../lib/utils'

/**
 * 設計 11–18：桌機以頂部導航取代底部 tab，1024px 以上才出現。
 *
 * 順序刻意跟手機底部 tab 的心智模型一致：今日 → 練習（中心）→ 練習中心裡最常回訪的
 * 幾個目的地 → 統計。第二格是 /practice 而不是 /chapters，這樣兩種裝置上「練習」
 * 這個字指向同一個地方。
 */
const LINKS: { label: string; href: string; exact?: boolean; alsoMatch?: string[] }[] = [
  { label: '今日', href: '/', exact: true },
  {
    label: '練習',
    href: '/practice',
    exact: true,
    alsoMatch: [
      '/chapters',
      '/wrong-questions',
      '/vocab-review',
      '/practice/vocab',
      '/practice/grammar',
      '/practice/reading',
      '/practice/formulas',
    ],
  },
  { label: '學習路徑', href: '/path' },
  { label: '模擬考', href: '/practice/mock' },
  { label: '統計', href: '/stats' },
]

function isActive(
  pathname: string,
  href: string,
  exact?: boolean,
  alsoMatch?: string[]
): boolean {
  if (exact ? pathname === href : pathname.startsWith(href)) return true
  return alsoMatch?.some((prefix) => pathname.startsWith(prefix)) ?? false
}

export function TopNav() {
  const { user } = useAuth()
  const pathname = usePathname()

  if (!user) return null

  const initial = (user.nickname || user.email || 'U').trim().charAt(0).toUpperCase()

  return (
    <header
      data-chrome="nav"
      className="sticky top-0 z-40 hidden w-full border-b border-[var(--ln)] bg-[var(--sf)] lg:block"
    >
      <div className="mx-auto flex h-14 w-full max-w-[1180px] items-center justify-between gap-4 px-6">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 text-[15px] font-bold tracking-tight text-[var(--tx)] transition-opacity hover:opacity-80"
        >
          <Image src="/logo.png?v=2" alt="TOEIC Flow" width={26} height={26} className="rounded-lg object-cover" />
          <span>每日多益</span>
        </Link>

        <nav
          className="flex items-center gap-1 rounded-xl border border-[var(--ln)] bg-[var(--bg)] p-1"
          aria-label="主導航"
        >
          {LINKS.map((link) => {
            const active = isActive(pathname, link.href, link.exact, link.alsoMatch)
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors duration-200',
                  active
                    ? 'bg-[var(--pr-sf)] font-bold text-[var(--pr)]'
                    : 'text-[var(--mu)] hover:bg-[var(--sf)] hover:text-[var(--tx)]'
                )}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2.5">
          <ThemeToggle compact />
          <Link
            href="/profile"
            title="個人設定"
            className={cn(
              'flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors duration-200',
              pathname.startsWith('/profile')
                ? 'border-[var(--pr-ln)] bg-[var(--pr-sf)] text-[var(--pr)]'
                : 'border-[var(--ln)] bg-[var(--bg)] text-[var(--mu)] hover:border-[var(--ln2)] hover:text-[var(--tx)]'
            )}
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[var(--pr-ln)] bg-[var(--pr-sf)] font-mono text-[11px] font-bold text-[var(--pr)]">
              {initial || <UserIcon className="h-3 w-3" />}
            </span>
            <span className="max-w-[112px] truncate">{user.nickname || user.email}</span>
          </Link>
        </div>
      </div>
    </header>
  )
}
