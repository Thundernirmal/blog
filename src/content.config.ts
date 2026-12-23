import { existsSync } from 'node:fs';
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Slugs and tags become addresses and folder names, so only what is safe in both is accepted.
const KEBAB_CASE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const KEBAB_CASE_RULE = 'use lowercase letters and digits, with single hyphens between words';

// YAML reads an unquoted date as a Date. An empty one is null, which z.coerce.date() would turn into 1970.
const date = z
  .union([z.date(), z.iso.date(), z.iso.datetime({ offset: true })], 'Give a real date, such as "2026-08-09" or "2026-08-09T00:00:00.000Z"')
  .pipe(z.coerce.date());

/** Which file took each slug, as two files loaded at once would otherwise overwrite each other unnoticed. */
const files = new Map<string, string>();

const blog = defineCollection({
  loader: glob({
    base: './src/content/blog',
    pattern: '**/*.md',
    generateId: ({ entry, base, data }) => {
      const slug = String(data.slug ?? entry.replace(/(?:\/index)?\.md$/, ''));
      if (data.slug === undefined && !KEBAB_CASE.test(slug)) {
        throw new Error(`src/content/blog/${entry}: “${slug}” cannot be its address. Rename it or add a slug: ${KEBAB_CASE_RULE}.`);
      }
      // While writing, a file may have changed its slug and freed the old one.
      for (const [taken, file] of files) if (file === entry) files.delete(taken);
      const other = files.get(slug);
      if (other && existsSync(new URL(other, base))) {
        throw new Error(`src/content/blog/${other} and src/content/blog/${entry} have the same slug, “${slug}”. Change one of them.`);
      }
      files.set(slug, entry);
      return slug;
    },
  }),
  schema: ({ image }) =>
    z
      .object({
        title: z.string().min(1),
        description: z.string().min(20),
        slug: z.string().regex(KEBAB_CASE, `Not a safe slug: ${KEBAB_CASE_RULE}`).optional(),
        publishedAt: date,
        updatedAt: date.optional(),
        draft: z.boolean().default(false),
        tags: z
          .array(z.string().trim().toLowerCase().regex(KEBAB_CASE, `Not a safe tag: ${KEBAB_CASE_RULE}`))
          .default([])
          .transform((tags) => [...new Set(tags)]),
        // The note's colour: its spine on the home page and the ground of its title. Pick it from the photograph.
        tone: z.enum(['mauve', 'pink', 'red', 'peach', 'yellow', 'green', 'teal', 'blue']).default('mauve'),
        heroImage: image().optional(),
        heroAlt: z.string().optional(),
        originalUrl: z.url().optional(),
        mediumId: z.string().optional(),
        archived: z.boolean().default(false),
      })
      .superRefine((data, context) => {
        if (data.heroImage && !data.heroAlt?.trim()) {
          context.addIssue({
            code: 'custom',
            path: ['heroAlt'],
            message: 'heroAlt is required when heroImage is present',
          });
        }
      }),
});

export const collections = { blog };
