const mongoose = require('mongoose');
const { normalizeSanskritSearch } = require('../utils/sanskritNormalizer');

const passageSchema = new mongoose.Schema(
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
      index: true,
    },
    chapterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Chapter',
      required: true,
    },
    passageNumber: {
      type: Number,
      required: true,
    },
    displayReference: {
      type: String,
      default: '', // e.g. "BG 2.47", "RV 3.62.10"
      index: true,
    },
    passageType: {
      type: String,
      enum: ['Shloka', 'Mantra', 'Sutra', 'Prose', 'Richa', 'Anuvaka'],
      default: 'Shloka',
    },
    sanskritText: {
      type: String,
      required: [true, 'Original Sanskrit Devanagari is mandatory'],
      trim: true,
    },
    transliteration: {
      type: String,
      required: [true, 'IAST transliteration is mandatory'],
      trim: true,
    },
    teluguScript: {
      type: String,
      default: '',
    },
    wordByWordMeaning: [
      {
        word: String,
        transliteration: String,
        teluguMeaning: String,
        hindiMeaning: String,
        englishMeaning: String,
      },
    ],
    meter: {
      type: String,
      default: 'Anushtup',
    },
    deity: {
      type: String,
      default: '',
    },
    rishi: {
      type: String,
      default: '',
    },
    variants: [
      {
        editionName: String,
        alternateReading: String,
        note: String,
      },
    ],
    status: {
      type: String,
      enum: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'PUBLISHED'],
      default: 'PUBLISHED',
      index: true,
    },
    verificationStatus: {
      type: String,
      enum: ['VERIFIED', 'PENDING_REVIEW', 'UNVERIFIED'],
      default: 'VERIFIED',
      index: true,
    },
    sourceCitation: {
      type: String,
      default: '',
    },
    normalizedSearch: {
      type: String,
      index: true,
    },

    // ── Phase 2 / 3: Canonical verse ID & ingestion provenance ───────────────
    sectionNumber: {
      type: Number,
      default: null,
    },
    localChapterNumber: {
      type: Number,
      default: null,
    },
    canonicalVerseId: {
      // BG.CC.VVV, VR.KK.SSS.VVV, or MB.PP.AAA.VVV; unique within (scriptureId, editionId)
      type: String,
      default: '',
      trim: true,
    },
    rawSourceText: {
      // Immutable verbatim text from source file (never normalised, never overwritten)
      type: String,
      default: '',
    },
    originalSourceVerseNumber: {
      // Source numbering when it differs from canonical (for 701-verse sources)
      type: String,
      default: '',
    },
    isAlternateNumberingVerse: {
      // true for BG.13.000 (the extra verse in 701-verse convention)
      type: Boolean,
      default: false,
    },
    alternateReferences: {
      // e.g. ['701: BG 13.1'] mapping from 701-to-700 or vice versa
      type: [String],
      default: [],
    },
    variantRelationships: [
      {
        relatedPassageId: { type: mongoose.Schema.Types.ObjectId, ref: 'Passage', default: null },
        targetCanonicalId: { type: String, default: '' },
        editionName: { type: String, default: '' },
        relationType: { type: String, default: '' },
        variantType: {
          type: String,
          enum: ['ORTHOGRAPHIC', 'SUBSTANTIVE', 'LACUNA', 'PRECEDES_UNNUMBERED_OPENING', 'ALTERNATE_NUMBERING'],
          default: 'ALTERNATE_NUMBERING',
        },
        note: { type: String, default: '' },
      },
    ],
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SourceRegistry',
      default: null,
    },
    ingestionBatchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'IngestionBatch',
      default: null,
    },
    isOcrDerived: {
      type: Boolean,
      default: false,
    },
    ocrConfidence: {
      // 0.0–1.0 from OCR engine
      type: Number,
      default: null,
    },
    sourceChecksum: {
      // SHA-256 of (canonicalVerseId + rawSourceText) for idempotency
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

passageSchema.pre('save', function (next) {
  if (this.isModified('sanskritText') || this.isModified('transliteration')) {
    const rawCombined = `${this.sanskritText || ''} ${this.transliteration || ''} ${this.displayReference || ''}`;
    this.normalizedSearch = normalizeSanskritSearch(rawCombined);
  }
  next();
});

passageSchema.index({ chapterId: 1, passageNumber: 1 }, { unique: true });
passageSchema.index({ chapterId: 1, status: 1, passageNumber: 1 });
passageSchema.index({ scriptureId: 1, status: 1, passageNumber: 1 });
passageSchema.index({ normalizedSearch: 'text' });
// Phase 2: canonical verse ID indexes
passageSchema.index({ canonicalVerseId: 1, status: 1 });
passageSchema.index(
  { scriptureId: 1, editionId: 1, canonicalVerseId: 1 },
  {
    unique: true,
    partialFilterExpression: { canonicalVerseId: { $type: 'string', $gt: '' } },
  }
);
passageSchema.index({ ingestionBatchId: 1, status: 1 });

module.exports = mongoose.models.Passage || mongoose.model('Passage', passageSchema);
