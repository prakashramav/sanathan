const { z } = require('zod');

const MAX_QUERY_LENGTH = 150;

const searchQuerySchema = z.object({
  q: z
    .string({ invalid_type_error: 'Search query must be a text string.' })
    .max(MAX_QUERY_LENGTH, `Search query must not exceed ${MAX_QUERY_LENGTH} characters.`)
    .optional(),
  lang: z
    .enum(['sa', 'te', 'hi', 'en'])
    .optional(),
  category: z
    .string()
    .max(80)
    .optional(),
  scriptureId: z
    .string()
    .regex(/^[a-f\d]{24}$/i, 'Invalid scriptureId format.')
    .optional()
    .or(z.literal('')),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(15),
});

const suggestionsQuerySchema = z.object({
  q: z
    .string({ invalid_type_error: 'Suggestion query must be a text string.' })
    .max(MAX_QUERY_LENGTH, `Suggestion query must not exceed ${MAX_QUERY_LENGTH} characters.`)
    .optional(),
});

module.exports = {
  MAX_QUERY_LENGTH,
  searchQuerySchema,
  suggestionsQuerySchema,
};
