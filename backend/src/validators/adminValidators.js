const { z } = require('zod');

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier format');

const reviewIdParamSchema = z.object({
  reviewId: objectIdString,
});

const reviewListQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'ALL']).optional().default('PENDING'),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
});

const decideReviewSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED', 'CHANGES_REQUESTED']),
    comments: z.string().trim().max(2000, 'Reviewer comments cannot exceed 2000 characters').optional().default(''),
    orthographyVerified: z.boolean().optional(),
    sourceVerified: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if ((data.decision === 'REJECTED' || data.decision === 'CHANGES_REQUESTED') && !data.comments) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['comments'],
        message: 'Reviewer comments are required when rejecting or requesting changes.',
      });
    }
  });

const auditLogQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

module.exports = {
  reviewIdParamSchema,
  reviewListQuerySchema,
  decideReviewSchema,
  auditLogQuerySchema,
};
