import config from '@/site-config'
import { ALL_CATEGORY, orderCategories } from './categories'
import {
  getCollectionsByCategory, getPostsByLocale, getUniqueCategories, getUniqueTags,
  sortMDByDate, sortMDByTitle, type BlogPostEntry
} from './server'

import { sortModes, sortPath, type SortMode } from './list-routes'

export interface ListProps {
  posts: BlogPostEntry[]
  total: number
  currentPage: number
  lastPage: number
  sort: SortMode
  category?: { previous: string, next: string, tags: string[] }
}

// Generate each ordering before pagination so links work without client-side re-sorting.
export async function postLists(locale: string, section: 'blog' | 'tags') {
  const all = await getPostsByLocale(locale)
  const size = config.content?.blogPageSize || 15
  const names = section === 'blog'
    ? [ALL_CATEGORY.slug, ...orderCategories(getUniqueCategories(all))]
    : getUniqueTags(all)

  return names.flatMap((name, i) => {
    const entries = section === 'tags'
      ? all.filter(post => post.data.tags.includes(name))
      : name === ALL_CATEGORY.slug ? all : getCollectionsByCategory(all, name)
    const category = section === 'blog' ? {
      previous: names[(i + names.length - 1) % names.length],
      next: names[(i + 1) % names.length],
      tags: getUniqueTags(sortMDByTitle(entries))
    } : undefined
    const lastPage = Math.max(1, Math.ceil(entries.length / size))
    const title = sortMDByTitle(entries)
    const date = sortMDByDate(entries)
    const orders = {
      'title-asc': title, 'title-desc': [...title].reverse(),
      'date-desc': date, 'date-asc': [...date].reverse()
    }
    return sortModes.flatMap(sort =>
      Array.from({ length: lastPage }, (_, index) => {
        const path = sortPath('', sort) + (index ? '/' + (index + 1) : '')
        return {
          params: { [category ? 'category' : 'tag']: name, page: path.slice(1) || undefined },
          props: {
            category, sort, currentPage: index + 1, lastPage, total: entries.length,
            posts: orders[sort].slice(index * size, (index + 1) * size)
          } satisfies ListProps
        }
      })
    )
  })
}
