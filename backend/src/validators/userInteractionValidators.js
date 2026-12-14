const { z } = require('zod');

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier format');

const idParamSchema = z.object({
  id: objectIdString,
});

const bookmarkSchema = z.object({
  passageId: objectIdString,
  collectionId: objectIdString.optional().nullable(),
  label: z.string().trim().max(80, 'Bookmark label cannot exceed 80 characters').optional().default('Sacred Verse'),
  colorTag: z.string().trim().max(20).optional().default('#d97706'),
});

const updateBookmarkSchema = z.object({
  collectionId: objectIdString.optional().nullable(),
  label: z.string().trim().min(1, 'Label cannot be empty').max(80, 'Bookmark label cannot exceed 80 characters').optional(),
  colorTag: z.string().trim().max(20).optional(),
}).refine(
  (data) => data.collectionId !== undefined || data.label !== undefined || data.colorTag !== undefined,
  { message: 'At least one field must be provided to update bookmark' }
);

const bookmarkCollectionSchema = z.object({
  name: z.string().trim().min(1, 'Collection name is required').max(80, 'Collection name cannot exceed 80 characters'),
  description: z.string().trim().max(240, 'Description cannot exceed 240 characters').optional().default(''),
  color: z.string().trim().max(20).optional().default('#8B1E24'),
});

const personalNoteSchema = z.object({
  passageId: objectIdString,
  noteText: z.string().trim().min(1, 'Note content cannot be empty').max(5000, 'Note cannot exceed 5000 characters'),
  isPrivate: z.boolean().optional().default(true),
  tags: z.array(z.string().trim().max(40)).max(15).optional().default([]),
});

const updateNoteSchema = z.object({
  noteText: z.string().trim().min(1, 'Note content cannot be empty').max(5000, 'Note cannot exceed 5000 characters').optional(),
  isPrivate: z.boolean().optional(),
  tags: z.array(z.string().trim().max(40)).max(15).optional(),
}).refine(
  (data) => data.noteText !== undefined || data.isPrivate !== undefined || data.tags !== undefined,
  { message: 'At least one field must be provided to update note' }
);

const updateProgressSchema = z
  .object({
    scriptureId: objectIdString,
    chapterId: objectIdString,
    passageId: objectIdString.optional(),
    passageIds: z.array(objectIdString).min(1).max(500).optional(),
    completed: z.boolean().optional().default(true),
    markChapterComplete: z.boolean().optional(),
    checkpointOnly: z.boolean().optional().default(false),
    percentCompleted: z.number().min(0).max(100).optional(),
  })
  .refine(
    (data) =>
      Boolean(data.passageId) ||
      (Array.isArray(data.passageIds) && data.passageIds.length > 0) ||
      data.markChapterComplete !== undefined ||
      data.checkpointOnly === true,
    { message: 'passageId, passageIds, markChapterComplete, or checkpointOnly is required' }
  );

module.exports = {
  idParamSchema,
  bookmarkSchema,
  updateBookmarkSchema,
  bookmarkCollectionSchema,
  personalNoteSchema,
  updateNoteSchema,
  updateProgressSchema,
};
