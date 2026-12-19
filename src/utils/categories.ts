/** 文章分类白名单，导航和分类页共用。 */
export interface CategoryDef {
  /** frontmatter 里 category 的取值，同时进 URL：/blog/<slug> */
  slug: string
  /** 英文显示名 */
  en: string
  /** 中文显示名（默认） */
  zh: string
}

export const CATEGORIES: CategoryDef[] = [
  { slug: 'algo', en: 'Algorithm Contest', zh: '算法竞赛' },
  { slug: 'technical', en: 'Technical', zh: '技术笔记' },
  { slug: 'daily-life', en: 'Daily Life', zh: '日常随笔' }
]

/**
 * “全部”是虚拟分类：文章 frontmatter 里永远不会写它，
 * 只用于导航下拉的第一个入口与 /blog/all 列表页。
 */
export const ALL_CATEGORY: CategoryDef = { slug: 'all', en: 'All', zh: '全部' }

/** 导航与分类页的展示顺序（不含 All，All 由调用方单独置顶） */
export const CATEGORY_ORDER: string[] = CATEGORIES.map(category => category.slug)

/** 按预设顺序筛出真实存在的分类 */
export function orderCategories(allCategories: string[]): string[] {
  return CATEGORY_ORDER.filter(slug => allCategories.includes(slug))
}

/** 单个分类的显示名，未知分类回退成 slug 本身 */
export function categoryName(slug: string, locale?: string): string {
  if (slug === ALL_CATEGORY.slug) return locale === 'en' ? ALL_CATEGORY.en : ALL_CATEGORY.zh
  const found = CATEGORIES.find(category => category.slug === slug)
  if (!found) return slug
  return locale === 'en' ? found.en : found.zh
}
