import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import type * as NodeSqlite from 'node:sqlite'

// Vite 5 的內建模組清單沒有 sqlite，靜態 import 'node:sqlite' 會被去掉前綴後解析失敗，
// 所以在執行期用 Node 自己的 require 載入。
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof NodeSqlite

/**
 * 在記憶體 SQLite 上跑真的 migrations，外面包成 D1 的 prepare/bind/first/all/run 介面。
 * tests/functions-api.test.ts 的 mock 是比對 SQL 字串，驗不到 GROUP BY、date() 時區換算
 * 這類「SQL 本身對不對」的行為；需要驗這些的測試用這個。
 * node:sqlite 是 Node 22 內建，Node 20 沒有。
 */
export function createSqliteD1() {
  const sqlite = new DatabaseSync(':memory:')
  const migrationsDir = fileURLToPath(new URL('../../migrations/', import.meta.url))
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(join(migrationsDir, file), 'utf8'))
  }

  type Value = string | number | null
  function statement(sql: string, params: Value[] = []) {
    return {
      bind: (...args: Value[]) => statement(sql, args),
      async first() {
        return sqlite.prepare(sql).get(...params) ?? null
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...params) }
      },
      async run() {
        sqlite.prepare(sql).run(...params)
        return { success: true }
      },
    }
  }

  return {
    db: { prepare: (sql: string) => statement(sql) },
    sqlite,
  }
}
