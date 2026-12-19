import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import * as pagefind from 'pagefind'
import { fileURLToPath } from 'node:url'
// Astro
import type { AstroIntegration, RehypePlugins, RemarkPlugins } from 'astro'
// Integrations
import mdx from '@astrojs/mdx'
import sitemap from '@astrojs/sitemap'
import tailwind from '@astrojs/tailwind'
import rehypeExternalLinks from 'rehype-external-links'

import { remarkAddZoomable, remarkReadingTime } from './plugins/remark-plugins'
import { UserConfigSchema, type UserInputConfig } from './types/user-config'
import { canonicalPath } from './utils/list-routes'
import { parseWithFriendlyErrors } from './utils/error-map'

export default function AstroAxiIntegration(opts: UserInputConfig): AstroIntegration {
  return {
    name: 'astro-axi',
    hooks: {
      'astro:config:setup': async ({ config, updateConfig }) => {
        const integrations: AstroIntegration[] = []
        const remarkPlugins: RemarkPlugins = []
        const rehypePlugins: RehypePlugins = []
        const userConfig = parseWithFriendlyErrors(
          UserConfigSchema,
          opts,
          'Invalid config passed to astro-axi integration'
        )

        // Add built-in integrations only if they are not already added by the user through the
        // config or by a plugin.
        const allIntegrations = [...config.integrations, ...integrations]
        if (!allIntegrations.find(({ name }) => name === '@astrojs/sitemap')) {
          integrations.push(sitemap({ filter: url => canonicalPath(url) === url }))
        }
        if (!allIntegrations.find(({ name }) => name === '@astrojs/mdx')) {
          integrations.push(mdx({ optimize: true }))
        }
        if (!allIntegrations.find(({ name }) => name === '@astrojs/tailwind')) {
          integrations.push(tailwind({ applyBaseStyles: false }))
        }

        // Add supported remark plugins based on user config.
        if (userConfig.integ.mediumZoom.enable)
          remarkPlugins.push([remarkAddZoomable, userConfig.integ.mediumZoom.options])
        remarkPlugins.push(remarkReadingTime)

        // Add supported rehype plugins based on user config.
        rehypePlugins.push([
          rehypeExternalLinks,
          {
            content: { type: 'text', value: userConfig.content?.externalLinksContent || ' ↗' },
            target: '_blank',
            rel: ['nofollow', 'noopener', 'noreferrer']
          }
        ])
        const selfIndex = config.integrations.findIndex((i) => i.name === 'astro-axi')
        config.integrations.splice(selfIndex + 1, 0, ...integrations)

        updateConfig({
          markdown: {
            remarkPlugins,
            rehypePlugins
          },
          scopedStyleStrategy: 'where',
          // If not already configured, default to prefetching all links on hover.
          prefetch: config.prefetch ?? { prefetchAll: true }
        })
      },

      'astro:server:setup': ({ server }) => {
        server.middlewares.use((req, res, next) => {
          const { pathname, search } = new URL(req.url ?? '/', 'http://localhost')
          if (!/^\/zh(\/|$)/.test(pathname)) return next()
          res.writeHead(302, { Location: '/' + pathname.slice(3).replace(/^\/+/, '') + search })
          res.end()
        })
      },

      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir)
        if (opts.integ.pagefind) {
          try {
            const { index, errors } = await pagefind.createIndex()
            if (!index || errors.length) throw new Error(errors.join('\n') || 'Pagefind failed to start')
            const result = await index.addDirectory({ path: root })
            if (result.errors.length) throw new Error(result.errors.join('\n'))
            const output = await index.writeFiles({ outputPath: join(root, 'pagefind') })
            if (output.errors.length) throw new Error(output.errors.join('\n'))
            logger.info('Pagefind processed ' + result.page_count + ' HTML files')
          } finally {
            await pagefind.close()
          }
        }

        // GitHub Pages serves static files. Keep old /zh links out of the search index.
        for (const file of await readdir(root, { recursive: true })) {
          const path = file.replaceAll('\\', '/')
          if (!/(^|\/)index\.html$/.test(path) || /^(en|zh)\//.test(path)) continue
          if (canonicalPath('/' + path) !== '/' + path) continue
          const target = '/' + path.split('/').slice(0, -1).map(encodeURIComponent).join('/')
          const redirect = target.replace(/\/$/, '') || '/'
          const dest = join(root, 'zh', file)
          await mkdir(dirname(dest), { recursive: true })
          await writeFile(dest, [
            '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="robots" content="noindex">',
            '<title>页面已迁移</title>',
            '<link rel="canonical" href="' + redirect + '">',
            '<script>location.replace(' + JSON.stringify(redirect) + ' + location.search + location.hash)</script>',
            '<noscript><meta http-equiv="refresh" content="0;url=' + redirect + '"></noscript>',
            '<a href="' + redirect + '">继续访问</a></html>'
          ].join(''))
        }
      }
    }
  }
}
