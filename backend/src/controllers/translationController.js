const { Translation, AuditLog } = require('../models');
const { successResponse, errorResponse } = require('../utils/response');

const getTranslationsByPassage = async (req, res, next) => {
  try {
    const { passageId } = req.params;
    const translations = await Translation.find({ passageId, status: 'PUBLISHED' }).sort({ language: 1 });
    return successResponse(res, { translations }, 'Translations retrieved.');
  } catch (error) {
    next(error);
  }
};

const createTranslation = async (req, res, next) => {
  try {
    const payload = { ...req.body };
    if (payload.isMachineGenerated) {
      if (['APPROVED', 'PUBLISHED'].includes(payload.status)) {
        return errorResponse(
          res,
          'Machine-generated translations cannot be published and must remain in DRAFT/IN_REVIEW status.',
          400,
          'MACHINE_TRANSLATION_CANNOT_PUBLISH'
        );
      }
      payload.status = 'DRAFT';
      payload.verificationStatus = 'UNVERIFIED';
    }

    const translation = await Translation.create({
      ...payload,
      verifiedBy:
        !payload.isMachineGenerated && (req.user.role === 'admin' || req.user.role === 'reviewer')
          ? req.user._id
          : null,
      verifiedAt:
        !payload.isMachineGenerated && (req.user.role === 'admin' || req.user.role === 'reviewer')
          ? new Date()
          : null,
    });

    await AuditLog.create({
      userId: req.user._id,
      action: 'SUBMIT_TRANSLATION',
      targetEntity: 'Translation',
      targetId: translation._id,
      metadata: { language: translation.language, translator: translation.translator },
      ipAddress: req.ip || '',
    });

    return successResponse(res, { translation }, 'Translation submitted successfully.', 201);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getTranslationsByPassage,
  createTranslation,
};
