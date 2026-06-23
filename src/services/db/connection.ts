import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js'
import { runMigrations, seedDefaults } from './migrations'

export interface DbHandle {
  exec(sql: string): void
  run(sql: string, params?: unknown[]): void
  getOne<T>(sql: string, params?: unknown[]): T | undefined
  getAll<T>(sql: string, params?: unknown[]): T[]
  getUserVersion(): number
  setUserVersion(version: number): void
  exportBinary(): Uint8Array
  close(): void
  raw: Database
}

let sqlJsPromise: Promise<SqlJsStatic> | null = null

function wasmLocatePath(file: string): string {
  if (import.meta.env.VITEST) {
    return `${process.cwd()}/node_modules/sql.js/dist/${file}`
  }
  return `/${file}`
}

async function loadSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = initSqlJs({
      locateFile: wasmLocatePath,
    })
  }
  return sqlJsPromise
}

function wrapDatabase(db: Database): DbHandle {
  return {
    raw: db,
    exec(sql: string) {
      db.run(sql)
    },
    run(sql: string, params: unknown[] = []) {
      db.run(sql, params as (string | number | null | Uint8Array)[])
    },
    getOne<T>(sql: string, params: unknown[] = []): T | undefined {
      const stmt = db.prepare(sql)
      stmt.bind(params as (string | number | null)[])
      if (stmt.step()) {
        const row = stmt.getAsObject() as T
        stmt.free()
        return row
      }
      stmt.free()
      return undefined
    },
    getAll<T>(sql: string, params: unknown[] = []): T[] {
      const stmt = db.prepare(sql)
      stmt.bind(params as (string | number | null)[])
      const rows: T[] = []
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T)
      }
      stmt.free()
      return rows
    },
    getUserVersion() {
      const row = this.getOne<{ user_version: number }>('PRAGMA user_version')
      return row?.user_version ?? 0
    },
    setUserVersion(version: number) {
      this.exec(`PRAGMA user_version = ${version}`)
    },
    exportBinary() {
      return db.export()
    },
    close() {
      db.close()
    },
  }
}

const STORAGE_KEY = 'topaznest.db'

export async function initDb(persist = true): Promise<DbHandle> {
  const SQL = await loadSqlJs()
  let db: Database

  if (persist && typeof indexedDB !== 'undefined') {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      const binary = Uint8Array.from(atob(saved), (c) => c.charCodeAt(0))
      db = new SQL.Database(binary)
    } else {
      db = new SQL.Database()
    }
  } else {
    db = new SQL.Database()
  }

  const handle = wrapDatabase(db)
  runMigrations(handle)
  seedDefaults(handle)
  return handle
}

export function persistDb(handle: DbHandle): void {
  if (typeof localStorage === 'undefined') return
  const binary = handle.exportBinary()
  let binaryStr = ''
  for (let i = 0; i < binary.length; i++) {
    binaryStr += String.fromCharCode(binary[i])
  }
  localStorage.setItem(STORAGE_KEY, btoa(binaryStr))
}

export async function createInMemoryDb(): Promise<DbHandle> {
  const SQL = await loadSqlJs()
  const db = new SQL.Database()
  const handle = wrapDatabase(db)
  runMigrations(handle)
  seedDefaults(handle)
  return handle
}
