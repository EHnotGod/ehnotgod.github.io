import { slug as githubSlug } from 'github-slugger'

// Only the article folder contributes to its URL. The locale suffix is used by getBlogCollectionEn.
export function blogEntryId(entry: string, slug?: unknown): string {
  if (typeof slug === 'string' && slug) return slug

  const parts = entry.replaceAll('\\', '/').split('/')
  const id = githubSlug(parts.at(-2) ?? '')
  if (!id) throw new Error(`文章缺少有效的目录名：${entry}`)
  return parts.at(-1)?.startsWith('index-en.') ? `${id}/index-en` : id
}
