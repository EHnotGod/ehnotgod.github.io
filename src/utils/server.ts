import { getCollection, type CollectionEntry } from 'astro:content'

export type BlogPostEntry = CollectionEntry<'blog'>

export const prod = import.meta.env.PROD

function isTranslation(post: BlogPostEntry) {
  return post.id.endsWith('/index-en')
}

export function getBlogCollection() {
  return getCollection('blog', post => !isTranslation(post) && (!prod || !post.data.draft))
}

export async function getBlogCollectionEn(): Promise<BlogPostEntry[]> {
  const entries = await getCollection('blog', post => !prod || !post.data.draft)
  const posts = new Map(entries.filter(post => !isTranslation(post)).map(post => [post.id, post]))
  for (const post of entries.filter(isTranslation)) {
    const id = post.id.replace(/\/index-en$/, '')
    posts.set(id, { ...post, id })
  }
  return [...posts.values()]
}

export function getPostsByLocale(locale?: string) {
  return locale === 'en' ? getBlogCollectionEn() : getBlogCollection()
}

export async function getPostCollections() {
  return await getCollection('postCollections')
}

export async function getPostsForCollection(collection: CollectionEntry<'postCollections'>, isEn: boolean = false) {
  const allPosts = isEn ? await getBlogCollectionEn() : await getBlogCollection()
  const blogList = collection.data.bloglist || []
  
  const postMap = new Map(allPosts.map(post => [post.id.toLowerCase(), post]))

  // Map the blogList to actual post entries, preserving blogList order
  return blogList
    .map(itemId => postMap.get(itemId.toLowerCase()))
    .filter((post): post is BlogPostEntry => post !== undefined)
}

function getYearFromCollection(
  collection: BlogPostEntry
): number | undefined {
  const dateStr = collection.data.updatedDate ?? collection.data.publishDate
  return dateStr ? dateStr.getUTCFullYear() : undefined
}

export function groupCollectionsByYear<T extends BlogPostEntry>(
  collections: T[]
): [number, T[]][] {
  const collectionsByYear = collections.reduce((acc, collection) => {
    const year = getYearFromCollection(collection)
    if (year !== undefined) {
      if (!acc.has(year)) {
        acc.set(year, [])
      }
      acc.get(year)!.push(collection)
    }
    return acc
  }, new Map<number, T[]>())

  return Array.from(
    collectionsByYear.entries()
  ).sort((a, b) => b[0] - a[0])
}


/** 自然排序：把标题拆成数字/非数字段，数字按数值比较（A2 < A10） */
export function naturalCompare(a: string, b: string): number {
  const pa = a.match(/\d+|\D+/g) ?? []
  const pb = b.match(/\d+|\D+/g) ?? []
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const xa = pa[i]
    const xb = pb[i]
    if (xa === undefined) return -1
    if (xb === undefined) return 1
    const na = /^\d+$/.test(xa)
    const nb = /^\d+$/.test(xb)
    let cmp: number
    if (na && nb) {
      const ai = BigInt(xa)
      const bi = BigInt(xb)
      cmp = ai < bi ? -1 : ai > bi ? 1 : xa.length - xb.length
    } else {
      cmp = xa < xb ? -1 : xa > xb ? 1 : 0
    }
    if (cmp !== 0) return cmp
  }
  return 0
}

export function sortMDByDate<T extends BlogPostEntry>(collections: T[]): T[] {
  return [...collections].sort((a, b) => {
    const aDate = a.data.updatedDate ?? a.data.publishDate
    const bDate = b.data.updatedDate ?? b.data.publishDate
    const diff = bDate.getTime() - aDate.getTime() || b.data.publishDate.getTime() - a.data.publishDate.getTime()
    if (diff) return diff
    return naturalCompare(a.data.title, b.data.title)
  })
}

/** Sort by title using natural order (G1 < G2 < ... < G10 < G31). */
export function sortMDByTitle<T extends BlogPostEntry>(collections: T[]): T[] {
  return [...collections].sort((a, b) => naturalCompare(a.data.title, b.data.title))
}

export function getAllTags(collections: BlogPostEntry[]) {
  return collections.flatMap((collection) => [...collection.data.tags])
}

export function getUniqueTags(collections: BlogPostEntry[]) {
  return [...new Set(getAllTags(collections))]
}

export function getUniqueTagsWithCount(collections: BlogPostEntry[]): [string, number][] {
  return [
    ...getAllTags(collections).reduce(
      (acc, t) => acc.set(t, (acc.get(t) || 0) + 1),
      new Map<string, number>()
    )
  ].sort((a, b) => b[1] - a[1])
}

export function getAllCategories(collections: BlogPostEntry[]) {
  return collections
    .map((collection) => collection.data.category)
    .filter((category): category is string => category !== undefined)
}

export function getUniqueCategories(collections: BlogPostEntry[]) {
  return [...new Set(getAllCategories(collections))]
}

/** Filter collections by category */
export function getCollectionsByCategory<T extends BlogPostEntry>(collections: T[], category: string): T[] {
  return collections.filter((collection) => collection.data.category === category)
}
