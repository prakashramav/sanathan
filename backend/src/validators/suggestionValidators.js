const { z } = require('zod');

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier format');

const suggestionIdParamSchema = z.object({
  id: objectIdString,
});

const createSuggestionSchema = z.object({
  bookTitle: z
    .string()
    .trim()
    .min(2, 'Book title must be at least 2 characters')
    .max(160, 'Book title cannot exceed 160 characters'),
  authorOrTradition: z.string().trim().max(140).optional().default(''),
  preferredLanguage: z.string().trim().max(40).optional().default('en'),
  category: z.string().trim().max(80).optional().default('Sacred Scripture'),
  sourceLinkOrEdition: z.string().trim().max(300).optional().default(''),
  reason: z.string().trim().max(1500).optional().default(''),
  submitterName: z.string().trim().max(120).optional(),
  submitterEmail: z
    .string()
    .trim()
    .email('Please provide a valid email address')
    .max(160)
    .optional()
    .or(z.literal('')),
});

const adminSuggestionListQuerySchema = z.object({
  status: z.enum(['NEW', 'UNDER_REVIEW', 'PLANNED', 'ADDED', 'DECLINED', 'ALL']).optional().default('ALL'),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

const updateSuggestionStatusSchema = z.object({
  status: z.enum(['NEW', 'UNDER_REVIEW', 'PLANNED', 'ADDED', 'DECLINED']),
  adminNotes: z.string().trim().max(1000).optional().default(''),
});

module.exports = {
  suggestionIdParamSchema,
  createSuggestionSchema,
  adminSuggestionListQuerySchema,
  updateSuggestionStatusSchema,
};
