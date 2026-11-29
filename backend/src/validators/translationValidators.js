const { z } = require('zod');

const createTranslationSchema = z
  .object({
    passageId: z.string().min(10),
    language: z.enum(['te', 'hi', 'en', 'sa']),
    translatedText: z.string().min(1, 'Translation text cannot be empty'),
    translationType: z.enum(['Literal', 'Interpretive', 'Scholarly', 'WordByWord']).default('Literal'),
    translator: z.string().min(2, 'Translator credit must be attributed'),
    attributionSource: z.string().min(2, 'Source publication is required'),
    license: z.string().optional().default('Public Domain / Creative Commons'),
    isMachineGenerated: z.boolean().optional().default(false),
    status: z.enum(['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED']).default('DRAFT'),
  })
  .superRefine((data, ctx) => {
    if (data.isMachineGenerated && ['APPROVED', 'PUBLISHED'].includes(data.status)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['status'],
        message: 'Machine-generated translations can only be saved as unpublished DRAFT/IN_REVIEW drafts.',
      });
    }
  });

module.exports = {
  createTranslationSchema,
};
