import { french } from './locales/fr'

// Only an explicit user choice changes the language. Browser and OS settings
// never change the default console, API, or documentation language.
export type Language = 'en' | 'fr'
export function resolveLanguage(requested?: string | null, saved?: string | null): Language {
  if (requested === 'fr' || requested === 'en') return requested
  return saved === 'fr' ? 'fr' : 'en'
}
function initialLanguage(): Language {
  if (typeof window === 'undefined') return 'en'
  const requested = new URLSearchParams(location.search).get('lang')
  const selected = resolveLanguage(requested, localStorage.getItem('persio.language'))
  if (requested === 'fr' || requested === 'en') localStorage.setItem('persio.language', selected)
  document.documentElement.lang = selected
  return selected
}
export const language = initialLanguage()
export const home = language === 'fr' ? '/fr' : '/'
export function t(english: keyof typeof french): string {
  return language === 'fr' ? french[english] : english
}

export function localizeError(message: string): string {
  return Object.hasOwn(french, message) ? t(message as keyof typeof french) : message
}

const relative = new Intl.RelativeTimeFormat(language, { style: 'short', numeric: 'auto' })
export function relativeTime(value: number, unit: 'minute' | 'hour' | 'day') {
  return relative.format(value, unit)
}
export function documentCount(count: number) {
  return count.toLocaleString(language) + (count === 1 ? ' document' : ' documents')
}
export function monthlyPrice(price: number) {
  const money = new Intl.NumberFormat(language, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(price)
  return money + ' ' + t('per month')
}

// Demo events are backdated at import. Never translate real agent or user names.
export function displayActor(event: { actor: string; created_at: string }, demoCreatedAt?: string) {
  if (demoCreatedAt && Date.parse(event.created_at) < Date.parse(demoCreatedAt)) {
    for (const name of ['Kitchen agent', 'AI assistant'] as const) {
      if (event.actor === name || event.actor === french[name]) return t(name)
    }
  }
  return event.actor
}
