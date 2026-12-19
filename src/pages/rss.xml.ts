import { posix } from 'node:path'
import type { APIRoute, ImageMetadata } from 'astro'
import { getImage } from 'astro:assets'
import type { CollectionEntry } from 'astro:content'
import rss from '@astrojs/rss'
import type { Root } from 'mdast'
import rehypeStringify from 'rehype-stringify'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { unified } from 'unified'
import { visit } from 'unist-util-visit'
import config from '@/site-config'
import { getBlogCollection, sortMDByDate } from '@/server'

const images = import.meta.glob<{ default: ImageMetadata }>(
  '/src/content/blogs/**/*.{jpeg,jpg,png,gif,webp,avif,svg}'
)

async function renderContent(post: CollectionEntry<'blog'>, site: URL) {
  const page = new URL('/blog/' + post.id + '/', site)
  // Astro normalizes the slug, but Vite uses the actual case and punctuation on disk.
  const folder = posix.dirname('/' + post.filePath!.replaceAll('\\', '/'))
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(() => async (tree: Root) => {
      const pending: Promise<void>[] = []
      visit(tree, 'link', node => {
        node.url = new URL(node.url, page).href
      })
      visit(tree, 'image', node => {
        if (/^(\/|https?:)/.test(node.url)) {
          node.url = new URL(node.url, site).href
          return
        }
        const path = posix.join(folder, decodeURIComponent(node.url))
        const load = images[path]
        if (!load) throw new Error('RSS image not found: ' + path)
        pending.push(load().then(async image => {
          const optimized = await getImage({ src: image.default })
          node.url = new URL(optimized.src, site).href
        }))
      })
      await Promise.all(pending)
    })
    .use(remarkRehype)
    .use(rehypeStringify)
    .process(post.body ?? '')
  return String(file)
}

export const GET: APIRoute = async context => {
  const site = context.site ?? new URL(import.meta.env.SITE)
  const posts = sortMDByDate(await getBlogCollection())
  return rss({
    site,
    title: config.title,
    description: config.description ?? config.title,
    trailingSlash: false,
    stylesheet: '/scripts/pretty-feed-v3.xsl',
    xmlns: { h: 'http://www.w3.org/TR/html4/' },
    customData: '<language>zh-CN</language>',
    items: await Promise.all(posts.map(async post => {
      const { title, description, heroImage, publishDate } = post.data
      const cover = heroImage?.src
      const src = typeof cover === 'string' ? cover : cover?.src
      return {
        title, description, pubDate: publishDate,
        link: '/blog/' + post.id,
        content: await renderContent(post, site),
        customData: src ? '<h:img src="' + new URL(src, site).href.replaceAll('&', '&amp;') + '" />' : undefined
      }
    }))
  })
}
