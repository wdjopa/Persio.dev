import { t, relativeTime, language, localizeError } from './i18n'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Activity,
  BookOpen,
  Boxes,
  Braces,
  CalendarDays,
  Check,
  ChevronRight,
  CirclePlus,
  Copy,
  FileJson,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Package,
  Pencil,
  RotateCcw,
  Settings2,
  ShoppingCart,
  SlidersHorizontal,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react'

export type Base = { id: string; name: string; demo?: boolean }
export type Stats = { count: number; bytes: number; fields: Record<string, string>; updated_at: string }
export type Details = Base & {
  description: string
  collections: Record<string, Stats>
  writes: number[]
  created_at: string
}
export type Log = {
  id: string
  action: string
  collection?: string
  document_id?: string
  version?: number
  actor: string
  created_at: string
}
export type DocumentRow = {
  id: string
  _version: number
  _updated_at: string
  _created_at: string
  [key: string]: unknown
}
export type Key = {
  id: string
  name: string
  scope: string | null
  permissions: string[]
  created_at: string
  prefix: string
}
export const sections = {
  overview: [t('Overview'), LayoutDashboard],
  explorer: [t('Explorer'), Table2],
  activity: [t('Activity'), Activity],
  keys: [t('API keys'), KeyRound],
  settings: [t('Settings'), Settings2],
} as const
export type Section = keyof typeof sections
export type Overlay =
  | 'account'
  | 'database'
  | 'collection'
  | 'connect'
  | 'docs'
  | 'key'
  | 'search'
  | 'claim'
  | 'editor'
  | 'history'
  | 'revoke'
  | 'delete'
  | 'secret'
  | null

export async function api<T>(path: string, method = 'GET', body?: unknown, version?: number): Promise<T> {
  const response = await fetch('/' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(version ? { 'If-Match': String(version) } : {}) },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok)
    throw Object.assign(new Error(localizeError(result.error ?? t('Request failed.'))), {
      status: response.status,
    })
  return result
}
export function elapsed(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000))
  if (!minutes) return t('just now')
  if (minutes < 60) return relativeTime(-minutes, 'minute')
  if (minutes < 1440) return relativeTime(-Math.floor(minutes / 60), 'hour')
  return relativeTime(-Math.floor(minutes / 1440), 'day')
}
export function date(value: string) {
  return new Date(value).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })
}
export function size(bytes: number) {
  if (bytes < 1024) return [String(bytes), t('B')]
  const mega = bytes >= 1048576
  return [
    (bytes / (mega ? 1048576 : 1024)).toLocaleString(language, { maximumFractionDigits: 1 }),
    mega ? t('MiB') : t('KiB'),
  ]
}
export function fields({ _version, _updated_at, _created_at, id, ...data }: DocumentRow) {
  return data
}
export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      window.prompt(t('Copy the text'), text)
    }
  }
  return (
    <button
      type="button"
      className={'icon copy ' + (copied ? 'green' : '')}
      aria-label={copied ? t('Copied') : label || t('Copy')}
      title={copied ? t('Copied') : label || t('Copy')}
      onClick={copy}
    >
      {copied ? <Check /> : <Copy />}
    </button>
  )
}
export function Code({ text }: { text: string }) {
  return (
    <div className="code">
      <pre>{text}</pre>
      <CopyButton text={text} />
    </div>
  )
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={wide ? 'wide' : ''}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialogBody">
        <div className="row spread">
          <h2>{title}</h2>
          <button className="icon" aria-label={t('Close')} onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
const collectionIcons = {
  recipes: [BookOpen, 'purple'],
  meal_plans: [CalendarDays, 'blue'],
  inventory: [Package, 'amber'],
  shopping_list: [ShoppingCart, 'green'],
  preferences: [SlidersHorizontal, 'pink'],
  users: [Users, 'blue'],
  tasks: [ListChecks, 'green'],
} as const
export function CollectionIcon({ name }: { name: string }) {
  const [Icon, tint] = Object.hasOwn(collectionIcons, name)
    ? collectionIcons[name as keyof typeof collectionIcons]
    : ([
        [Braces, Boxes, FileJson][name.length % 3],
        ['blue', 'pink', 'amber', 'green', 'purple'][name.length % 5],
      ] as const)
  return (
    <span className={'tile ' + tint}>
      <Icon />
    </span>
  )
}
const actions: Record<string, string> = {
  create: t('Added to'),
  update: t('Updated in'),
  delete: t('Deleted from'),
  restore: t('Restored in'),
  'key.create': t('API key created'),
  'key.revoke': t('API key revoked'),
  'database.create': t('Database created'),
  'collection.create': t('Collection created'),
  claim: t('Database claimed'),
  settings: t('Settings updated'),
}
export function Feed({ logs, open, full = false }: { logs: Log[]; open: (l: Log) => void; full?: boolean }) {
  if (!logs.length) return <p className="empty">{t('No activity yet.')}</p>
  return (
    <div className={'feed ' + (full ? 'full' : '')}>
      {logs.map((log) => {
        const [Icon, color] =
          log.action === 'delete'
            ? [Trash2, 'red']
            : log.action === 'update'
              ? [Pencil, 'blue']
              : log.action === 'restore'
                ? [RotateCcw, 'purple']
                : log.action.includes('key')
                  ? [KeyRound, 'amber']
                  : [CirclePlus, 'green']
        return (
          <button
            className="event"
            key={log.id}
            disabled={!log.document_id && !log.collection}
            onClick={() => open(log)}
          >
            <span className={'bubble ' + color}>
              <Icon />
            </span>
            <span className="eventText">
              <span>
                {actions[log.action] || log.action} {log.collection && <code>{log.collection}</code>}
              </span>
              <small>
                {log.actor}
                {full && log.document_id && ' · ' + log.document_id + ' · v' + log.version}
              </small>
            </span>
            <time title={date(log.created_at)}>{full ? date(log.created_at) : elapsed(log.created_at)}</time>
            {full && <ChevronRight className="arrow" />}
          </button>
        )
      })}
    </div>
  )
}
