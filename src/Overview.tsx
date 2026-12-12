import { t, relativeTime } from './i18n'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Files,
  HardDrive,
  Layers3,
  Plug,
  Plus,
  Download,
} from 'lucide-react'
import { Artwork } from './Artwork'
import {
  type Details,
  type Log,
  type Overlay,
  type Section,
  CollectionIcon,
  CopyButton,
  Feed,
  elapsed,
  size,
} from './shared'

export function Overview({
  db,
  logs,
  show,
  go,
  open,
  online,
}: {
  db: Details
  logs: Log[]
  show: (o: Overlay) => void
  go: (section: Section, name?: string) => void
  open: (log: Log) => void
  online: boolean
}) {
  const entries = Object.entries(db.collections)
  const documents = entries.reduce((sum, [, c]) => sum + c.count, 0)
  const [value, unit] = size(entries.reduce((sum, [, c]) => sum + c.bytes, 0))
  const max = Math.max(...db.writes, 1)
  const stats = [
    [Layers3, 'Collections', entries.length],
    [Files, 'Documents', documents],
    [HardDrive, t('Storage'), value],
    [Activity, t('Writes · 24h'), db.writes.reduce((sum, n) => sum + n, 0)],
  ] as const
  return (
    <>
      <section className="hero">
        <Artwork />
        <div className="intro">
          <div className="row title">
            <h1>{db.name}</h1>
            <span className={'status ' + (online ? '' : 'offline')}>
              <i />
              {online ? t('Online') : t('Offline')}
            </span>
          </div>
          <div className="row dbid">
            <code>{db.id}</code>
            <CopyButton text={db.id} label={t('Copy database ID')} />
            {db.demo && <span>{t('Sample database')}</span>}
          </div>
          <div className="row actions">
            <button className="btn primary" onClick={() => show('connect')}>
              <Plug />
              {t('Connect')}
            </button>
            <a className="btn" href={'/' + db.id + '/export'} download>
              <Download />
              {t('Export')}
            </a>
          </div>
        </div>
      </section>
      <div className="stats panel">
        {stats.map(([Icon, label, count], i) => (
          <div className="stat" key={label}>
            <div className="row">
              <Icon />
              {label}
            </div>
            <div className="row value">
              {count}
              {i === 2 && <small>{unit}</small>}
              {i === 3 && (
                <div className="bars" aria-label={t('Writes per hour')}>
                  {db.writes.map((n, i) => (
                    <span
                      key={i}
                      style={{ height: Math.max(7, (n / max) * 100) + '%' }}
                      title={
                        n + ' ' + (n === 1 ? t('write') : t('writes')) + ' · ' + relativeTime(i - 23, 'hour')
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="panels">
        <section className="panel">
          <div className="panelHead">
            <h2>Collections</h2>
            <button className="btn compact" onClick={() => show('collection')}>
              <Plus />
              {t('New collection')}
            </button>
          </div>
          {entries.length ? (
            <div className="collectionList">
              <div className="collectionRow tableHead">
                <span>{t('Name')}</span>
                <span>Documents</span>
                <span>{t('Updated')}</span>
              </div>
              {entries.slice(0, 6).map(([name, c]) => (
                <button key={name} onClick={() => go('explorer', name)} className="collectionRow">
                  <span className="row">
                    <CollectionIcon name={name} />
                    <code>{name}</code>
                  </span>
                  <span>{c.count}</span>
                  <time>{elapsed(c.updated_at)}</time>
                  <ChevronRight className="arrow" />
                </button>
              ))}
            </div>
          ) : (
            <div className="empty">
              <Layers3 />
              <h3>{t('No collections yet')}</h3>
              <p>{t('Create a collection or insert your first document using the API.')}</p>
            </div>
          )}
          {entries.length > 0 && (
            <button className="panelFoot" onClick={() => go('explorer')}>
              <span>{t('Open explorer')}</span>
              <ArrowUpRight />
            </button>
          )}
        </section>
        <section className="panel">
          <div className="panelHead">
            <h2>{t('Recent activity')}</h2>
            <button className="link" onClick={() => go('activity')}>
              {t('View all')} <ArrowRight />
            </button>
          </div>
          <Feed logs={logs.slice(0, 5)} open={open} />
        </section>
      </div>
    </>
  )
}
