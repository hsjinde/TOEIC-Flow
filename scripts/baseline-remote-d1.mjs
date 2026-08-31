#!/usr/bin/env node
// 遠端 D1 migration baseline 一鍵腳本。
//
//   node baseline-d1.mjs            # 只探測 + 印出打算做什麼，不寫入（預設）
//   node baseline-d1.mjs --apply    # 真的執行 baseline INSERT 與 migrations apply
//   node baseline-d1.mjs --local    # 對 miniflare 的本機 sqlite 跑（拿來驗腳本本身）
//
// 為什麼需要它：0001-0005 是早年用 `wrangler d1 execute` 直接灌進遠端的，
// 沒留下 d1_migrations 記錄。直接跑 `migrations apply --remote` 會建出空的
// 記錄表、從 0001 重跑，在 0003 的 ALTER TABLE ADD COLUMN 以
// duplicate column name: selected_key 中斷（本機實測過）。
//
// 判準（刻意綁在探測結果上，不憑文件推測）：
//   0003 → 只有在 user_answer_history 真的已經有 selected_key 與 source 兩個
//          欄位時才 baseline。誤 baseline 的失敗模式是永久缺欄、無聲；不
//          baseline 而它其實已套用的失敗模式是吵的、擋住 deploy、可修。
//          不對稱在這裡，所以判斷綁在探測結果上，不憑文件推測。
//   0004 → 對生產資料下 DELETE，重跑的下檔風險不值得冒，一律 baseline。
//   其餘 → 全是 CREATE TABLE IF NOT EXISTS，讓 apply 重跑就好（0005 正是要的）。

import { execSync } from 'node:child_process'

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const SCOPE = args.includes('--local') ? '--local' : '--remote'
const DB = 'toeic-db'

function wrangler(extra, { json = false } = {}) {
  // 自己組命令字串而不是 execFileSync + shell:true：SQL 參數含空格、分號、
  // 單引號，交給 cmd.exe 重新斷詞會被拆爛（wrangler 會回報「必須提供
  // --command 或 --file」）。含特殊字元的參數一律用雙引號包住——SQL 裡沒有
  // 雙引號，所以這樣就夠。
  const cmd = ['npx', 'wrangler', 'd1', ...extra]
    .map((a) => (/[\s;'"()]/.test(a) ? `"${a}"` : a))
    .join(' ')
  const out = execSync(cmd, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  if (!json) return out
  const start = out.indexOf('[')
  if (start === -1) throw new Error(`看不懂 wrangler 的輸出:\n${out}`)
  return JSON.parse(out.slice(start))
}

function query(sql) {
  const res = wrangler(['execute', DB, SCOPE, '--json', '--command', sql], { json: true })
  return res.flatMap((r) => r.results ?? [])
}

console.log(`\n== 探測 ${SCOPE === '--local' ? '本機 miniflare' : '遠端'} D1 ==\n`)

// 一次問完三個未知。注意順序：這句必須在任何 `migrations list` 之前跑，
// 因為 list 會透過 initMigrationsTable 建出空的 d1_migrations，跑過之後
// 就再也分不清那張表本來有沒有。
const tables = query(
  "SELECT name, sql FROM sqlite_master WHERE type='table' AND name IN " +
    "('d1_migrations','user_answer_history','user_chapter_achievements');"
)
const byName = Object.fromEntries(tables.map((t) => [t.name, t.sql ?? '']))

const historySql = byName.user_answer_history ?? ''
const hasMigrationsTable = 'd1_migrations' in byName
// 0003 加了「兩個」欄位。D1 的多語句執行不是交易性的，所以「只套到第一句就
// 中斷」是可能的狀態；只測 selected_key 會把它誤判成已套用、把 0003 baseline
// 掉，source 就永遠補不上了——正是這支腳本要避開的那種無聲失敗。
const hasSelectedKey = /selected_key/.test(historySql)
const hasSource = /\bsource\b/.test(historySql)
const hasAchievements = 'user_chapter_achievements' in byName

console.log(`  d1_migrations 記錄表            : ${hasMigrationsTable ? '有' : '沒有（= 從沒用 migrations apply 管過）'}`)
console.log(`  user_answer_history.selected_key: ${hasSelectedKey ? '有' : '沒有'}`)
console.log(`  user_answer_history.source      : ${hasSource ? '有' : '沒有'}`)
console.log(`  user_chapter_achievements       : ${hasAchievements ? '有（0005 已套用）' : '沒有 ← /api/user/data 現在正在 500'}`)

if (hasSelectedKey !== hasSource) {
  console.error(
    '\n中止：0003 只套用了一半（selected_key 與 source 只有一個存在）。\n' +
      '這種狀態自動化處理不了——請手動補上缺的那一欄再重跑本腳本：\n' +
      `  ALTER TABLE user_answer_history ADD COLUMN ${hasSelectedKey ? 'source' : 'selected_key'} TEXT;\n`
  )
  process.exit(1)
}

let recorded = []
if (hasMigrationsTable) {
  recorded = query('SELECT name FROM d1_migrations ORDER BY id;').map((r) => r.name)
  console.log(`  已記錄的 migration              : ${recorded.length ? recorded.join(', ') : '(空表)'}`)
}

const toBaseline = []
if (!recorded.includes('0003_answer_detail.sql')) {
  if (hasSelectedKey && hasSource) toBaseline.push('0003_answer_detail.sql')
  else console.log('\n  → 0003 不 baseline：兩個欄位都不存在，代表它真的還沒套用，該讓 apply 去跑。')
}
if (!recorded.includes('0004_cleanup_ghost_wrong_questions.sql')) {
  toBaseline.push('0004_cleanup_ghost_wrong_questions.sql')
}

console.log('\n== 打算做的事 ==\n')
if (toBaseline.length === 0) {
  console.log('  1. 不需要 baseline，d1_migrations 已經涵蓋 0003/0004。')
} else {
  console.log(`  1. 把 ${toBaseline.join(' 與 ')} 記進 d1_migrations（INSERT OR IGNORE，冪等）`)
}
console.log(`  2. 跑 wrangler d1 migrations apply ${DB} ${SCOPE}`)

if (!APPLY) {
  console.log('\n（dry run，什麼都沒動。確認上面沒問題就加 --apply 再跑一次。）\n')
  process.exit(0)
}

if (toBaseline.length > 0) {
  console.log('\n-- baseline --')
  // migrations list 會順手把 d1_migrations 建出來（用 wrangler 自己的 DDL，
  // 不要手寫），所以先跑它再 INSERT。
  wrangler(['migrations', 'list', DB, SCOPE])
  const values = toBaseline.map((n) => `('${n}')`).join(',')
  query(`INSERT OR IGNORE INTO d1_migrations (name) VALUES ${values};`)
  console.log(`  已記錄：${toBaseline.join(', ')}`)
}

console.log('\n-- apply --')
console.log(wrangler(['migrations', 'apply', DB, SCOPE]))
