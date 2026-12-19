import config from '@/site-config'

export function getFormattedDate(
  date: string | number | Date,
  options?: Intl.DateTimeFormatOptions,
  locale?: string
) {
  return new Date(date).toLocaleDateString(locale === 'en' ? 'en-US' : config.locale.dateLocale, {
    ...config.locale.dateOptions,
    timeZone: 'UTC',
    ...options
  })
}
