import { defineCollection, z, type SchemaContext } from 'astro:content'
import { glob } from 'astro/loaders'
import { blogEntryId } from './utils/blog-entry-id'
import { CATEGORY_ORDER } from './utils/categories'

function removeDupsAndLowerCase(array: string[]) {
  if (!array.length) return array
  const lowercaseItems = array.map((str) => str.toLowerCase())
  const distinctItems = new Set(lowercaseItems)
  return Array.from(distinctItems)
}

const blogSchema = ({ image }: SchemaContext) =>
  z.object({
    // Required
    title: z.string().max(60),
    description: z.string().max(160),
    publishDate: z.coerce.date(),
    // Optional
    updatedDate: z.coerce.date().optional(),
    heroImage: z
      .object({
        src: image(),
        alt: z.string().optional(),
        inferSize: z.boolean().optional(),
        width: z.number().optional(),
        height: z.number().optional(),

        color: z.string().optional()
      })
      .optional(),
    tags: z.array(z.string()).default([]).transform(removeDupsAndLowerCase),
    category: z.string().refine(value => CATEGORY_ORDER.includes(value)),
    language: z.string(),
    draft: z.boolean().default(false),
    // Integrations
    pixivLink: z.string().optional()
  })

const blog = defineCollection({
  loader: glob({
    base: './src/content/blogs',
    pattern: ['**/index.{md,mdx}', '**/index-en.{md,mdx}'],
    generateId: ({ entry, data }) => blogEntryId(entry, data.slug)
  }),
  schema: blogSchema
})

const collectionSchema = ({ image }: SchemaContext) =>
  z.object({
    title: z.string(),
    /** Optional English title used on /en routes */
    title_en: z.string().optional(),
    description: z.string().optional(),
    /** Optional English description used on /en routes */
    description_en: z.string().optional(),
    heroImage: z
      .object({
        src: image(),
        alt: z.string().optional(),
        inferSize: z.boolean().optional(),
        width: z.number().optional(),
        height: z.number().optional()
      })
      .optional(),
    bloglist: z.array(z.string()).default([])
  })

const postCollections = defineCollection({
  loader: glob({ base: './src/content/collection', pattern: '**/*.{md,mdx}' }),
  schema: collectionSchema
})

export const collections = { blog, postCollections }
