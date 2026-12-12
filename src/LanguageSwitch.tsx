import { language } from './i18n'

export function LanguageSwitch() {
  const target = language === 'en' ? 'fr' : 'en'
  const label = target === 'fr' ? 'Français' : 'English'
  function changeLanguage() {
    const url = new URL(location.href)
    url.searchParams.set('lang', target)
    location.replace(url.href)
  }
  return (
    <button
      type="button"
      className="languageSwitch"
      onClick={changeLanguage}
      lang={target}
      title={label}
      aria-label={label}
    >
      {target.toUpperCase()}
    </button>
  )
}
