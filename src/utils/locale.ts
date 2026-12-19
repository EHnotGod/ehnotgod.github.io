import { getRelativeLocaleUrl } from 'astro:i18n'

export function getLocalizedUrl(locale: string | undefined, path: string) {
  return getRelativeLocaleUrl(locale ?? 'zh', path).replace(/\/$/, '') || '/'
}

export function readingLabel(value: unknown, locale?: string) {
  const text = String(value ?? '')
  return locale === 'en' ? text : text.replace(' min read', ' 分钟阅读')
}
