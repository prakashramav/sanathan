const { z } = require('zod');

const createPassageSchema = z.object({
  scriptureId: z.string().min(10),
  editionId: z.string().min(10),
  chapterId: z.string().min(10),
  passageNumber: z.number().positive(),
  displayReference: z.string().min(1),
  passageType: z.enum(['Shloka', 'Mantra', 'Sutra', 'Prose', 'Richa', 'Anuvaka']).default('Shloka'),
  sanskritText: z.string().min(1, 'Sanskrit Devanagari text is mandatory'),
  transliteration: z.string().min(1, 'IAST transliteration is mandatory'),
  teluguScript: z.string().optional().default(''),
  meter: z.string().optional().default('Anushtup'),
  deity: z.string().optional().default(''),
  rishi: z.string().optional().default(''),
  status: z.enum(['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED']).default('PUBLISHED'),
});

const updatePassageSchema = z.object({
  sanskritText: z.string().optional(),
  transliteration: z.string().optional(),
  teluguScript: z.string().optional(),
  meter: z.string().optional(),
  status: z.enum(['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED']).optional(),
  changeReason: z.string().optional().default('Editorial review'),
});

module.exports = {
  createPassageSchema,
  updatePassageSchema,
};
