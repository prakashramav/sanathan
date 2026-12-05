const mongoose = require('mongoose');

const chapterSchema = new mongoose.Schema(
  {
    scriptureId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Scripture',
      required: true,
    },
    editionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Edition',
      required: true,
    },
    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      default: null,
      index: true,
    },
    sectionNumber: {
      // Optional 1-based Kanda / Parva number for 3-level epics
      type: Number,
      default: null,
    },
    localChapterNumber: {
      // Optional Sarga / Adhyaya number scoped within Section while chapterNumber stays Edition-unique
      type: Number,
      default: null,
    },
    chapterNumber: {
      type: Number,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    transliteratedTitle: {
      type: String,
      default: '',
    },
    sanskritTitle: {
      type: String,
      default: '',
    },
    summary: {
      type: String,
      default: '',
    },
    passageCount: {
      type: Number,
      default: 0,
    },
    order: {
      type: Number,
      default: 0,
    },

    // ── Phase 2 / 3: Canonical identifier & ingestion provenance ─────────────
    canonicalChapterCode: {
      // e.g. 'BG.01' … 'BG.18', 'VR.01.001', 'MB.01.001'
      type: String,
      default: '',
      trim: true,
    },
    numberingConvention: {
      type: String,
      enum: ['700', '701', 'VR_VULGATE', 'VR_BORI', 'MB_VULGATE', 'MB_BORI', 'STANDARD', 'UNKNOWN'],
      default: 'UNKNOWN',
    },
    colophonText: {
      // Raw colophon Sanskrit from source (immutable after set)
      type: String,
      default: '',
    },
    ingestionBatchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IngestionBatch',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

chapterSchema.index({ editionId: 1, chapterNumber: 1 }, { unique: true });
chapterSchema.index({ scriptureId: 1, chapterNumber: 1 });
chapterSchema.index(
  { title: 'text', transliteratedTitle: 'text', sanskritTitle: 'text' },
  { default_language: 'none', language_override: 'textSearchLanguage' }
);

module.exports = mongoose.models.Chapter || mongoose.model('Chapter', chapterSchema);
