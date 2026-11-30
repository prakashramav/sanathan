const { z } = require('zod');

const createScriptureSchema = z.object({
  title: z.string().min(2),
  transliteratedTitle: z.string().min(2),
  sanskritTitle: z.string().min(2),
  slug: z.string().min(2),
  categoryId: z.string().min(10),
  description: z.string().optional().default(''),
  traditionalAuthor: z.string().optional().default('Traditional'),
  estimatedPeriod: z.string().optional().default('Ancient'),
  structuralType: z.enum(['ChapterVerse', 'MandalaSuktaMantra', 'KandaSargaShloka', 'SkandhaAdhyayaShloka', 'SutraPada', 'Custom']).default('ChapterVerse'),
  status: z.enum(['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED']).default('DRAFT'),
});

const createCategorySchema = z.object({
  name: z.string().min(2),
  slug: z.string().min(2),
  sanskritName: z.string().optional().default(''),
  description: z.string().optional().default(''),
  traditionalClassification: z.enum(['Shruti', 'Smriti', 'Purana', 'Upapurana', 'Itihasa', 'Darshana', 'Upaveda', 'Vedanga', 'Agama', 'Prakarana', 'Gita', 'Bhakti', 'Niti', 'Stotra', 'Kavya', 'Other']).default('Shruti'),
  displayOrder: z.number().optional().default(0),
});

const createEditionSchema = z.object({
  scriptureId: z.string().min(10),
  name: z.string().min(2),
  editor: z.string().optional().default('Traditional Committee'),
  publisher: z.string().optional().default('Public Domain'),
  publicationYear: z.number().optional(),
  recension: z.string().optional().default('Standard Vulgate'),
  license: z.string().optional().default('Public Domain'),
});

module.exports = {
  createScriptureSchema,
  createCategorySchema,
  createEditionSchema,
};
