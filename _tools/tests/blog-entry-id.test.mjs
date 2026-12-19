import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { parseFrontmatter } from '@astrojs/markdown-remark'
import { blogEntryId } from '../../src/utils/blog-entry-id.ts'

test('moving a post between topics preserves its public slug and translation ID', () => {
  const id = 'd7-倍增算法lca'
  assert.equal(blogEntryId('D7-倍增算法（LCA）/index.md'), id)
  assert.equal(blogEntryId('算法竞赛/D-图论/D7-倍增算法（LCA）/index.mdx'), id)
  assert.equal(blogEntryId('算法竞赛\\D-图论\\D7-倍增算法（LCA）\\index-en.md'), id + '/index-en')
  assert.equal(blogEntryId('技术笔记/新目录/index.md', 'old-name'), 'old-name')
})

test('no two posts in different folders overwrite the same blog entry', () => {
  const cwd = fileURLToPath(new URL('../../src/content/blogs/', import.meta.url))
  const entries = new Map()
  for (const file of globSync('**/{index,index-en}.{md,mdx}', { cwd })) {
    const { frontmatter } = parseFrontmatter(readFileSync(join(cwd, file), 'utf8'))
    const id = blogEntryId(file, frontmatter.slug)
    assert.ok(!entries.has(id), `重复的文章 ID ${id}：${file} 和 ${entries.get(id)}`)
    entries.set(id, file)
  }
  assert.ok(entries.size > 0)
})
