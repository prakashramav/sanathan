const express = require('express');
const { Readable } = require('stream');
const router = express.Router();
const config = require('../config/env');
const { authenticate } = require('../middleware/authMiddleware');
const { aiReaderLimiter } = require('../middleware/rateLimiter');
const { UserAiTranslation, Passage } = require('../models');
const { errorResponse, successResponse } = require('../utils/response');
const {
  buildAiTranslationQuotaKey,
  buildQuotaPayload,
  releaseFreeAiTranslationSlots,
  reserveFreeAiTranslationSlots,
  resolveUserEntitlement,
} = require('../utils/entitlements');

async function saveStoredUserTranslation(userId, quotaKey, payload, chapterId = '') {
  if (!userId || !quotaKey || !payload?.translatedText) return;
  try {
    const resolvedPassageId = String(payload.passageId || quotaKey.split(':')[0] || '').trim();
    const resolvedLang = String(payload.language || quotaKey.split(':')[1] || '')
      .trim()
      .toLowerCase();
    if (!resolvedPassageId || !resolvedLang) return;

    await UserAiTranslation.findOneAndUpdate(
      { userId, quotaKey },
      {
        $set: {
          passageId: resolvedPassageId,
          chapterId: String(chapterId || payload.chapterId || ''),
          displayReference: String(payload.displayReference || ''),
          language: resolvedLang,
          languageName: String(payload.languageName || ''),
          nativeName: String(payload.nativeName || ''),
          translatedText: String(payload.translatedText || ''),
          explanation: String(payload.explanation || ''),
          isAiGenerated: payload.isAiGenerated !== false,
          sourceType: String(payload.sourceType || 'AI_TRANSLATION'),
          engine: String(payload.engine || ''),
          translator: String(payload.translator || ''),
        },
      },
      { upsert: true }
    );
  } catch (err) {
    console.warn('[UserAiTranslation Save Notice]:', err.message);
  }
}

async function callAiJson(req, path, method = 'GET', body = null, timeoutMs = 20000) {
  const url = new URL(path, config.aiServiceUrl);
  if (method === 'GET' && req.query) {
    Object.entries(req.query).forEach(([key, val]) => {
      if (val !== undefined && val !== null) {
        url.searchParams.append(key, String(val));
      }
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const options = {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Service-Token': config.aiServiceKey,
      },
      signal: controller.signal,
    };
    if (body && (method === 'POST' || method === 'PUT')) {
      options.body = JSON.stringify(body);
    }

    const aiRes = await fetch(url.toString(), options);
    const data = await aiRes.json();
    return { ok: aiRes.ok, status: aiRes.status, data };
  } finally {
    clearTimeout(timeout);
  }
}

async function proxyToAi(req, res, path, method = 'GET', body = null, timeoutMs = 20000) {
  try {
    const { status, data } = await callAiJson(req, path, method, body, timeoutMs);
    return res.status(status).json(data);
  } catch (err) {
    console.warn(`[AI Proxy Notice] Unavailable at ${path}:`, err.message);
    return errorResponse(
      res,
      'Sanatana Dharma translation & TTS service is temporarily unavailable. Please verify that the Python FastAPI service is running.',
      503,
      'AI_SERVICE_UNAVAILABLE'
    );
  }
}

async function proxyBinaryToAi(req, res, path, timeoutMs = 120000) {
  try {
    const url = new URL(path, config.aiServiceUrl);
    if (req.query) {
      Object.entries(req.query).forEach(([key, val]) => {
        if (val !== undefined && val !== null) {
          url.searchParams.append(key, String(val));
        }
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    const aiRes = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        'X-Service-Token': config.aiServiceKey,
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!aiRes.ok) {
      const errBody = await aiRes.text();
      try {
        return res.status(aiRes.status).json(JSON.parse(errBody));
      } catch {
        return errorResponse(res, errBody || 'Audio synthesis failed.', aiRes.status, 'TTS_FAILED');
      }
    }

    const contentType = aiRes.headers.get('content-type') || 'audio/mpeg';
    const voiceHeader = aiRes.headers.get('x-tts-voice');
    const engineHeader = aiRes.headers.get('x-tts-engine');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', aiRes.headers.get('cache-control') || 'public, max-age=86400');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (voiceHeader) {
      res.setHeader('X-TTS-Voice', voiceHeader);
    }
    if (engineHeader) {
      res.setHeader('X-TTS-Engine', engineHeader);
    }

    if (aiRes.body && typeof Readable.fromWeb === 'function') {
      res.status(200);
      const nodeStream = Readable.fromWeb(aiRes.body);
      req.on('close', () => {
        if (!res.writableEnded) {
          controller.abort();
          nodeStream.destroy();
        }
      });
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          errorResponse(res, 'Vāgdhenu chanting stream interrupted.', 502, 'TTS_STREAM_ERROR');
        } else if (!res.writableEnded) {
          res.end();
        }
      });
      return nodeStream.pipe(res);
    }

    const buffer = Buffer.from(await aiRes.arrayBuffer());
    return res.status(200).send(buffer);
  } catch (err) {
    console.warn(`[AI Audio Proxy Notice] Unavailable at ${path}:`, err.message);
    return errorResponse(
      res,
      'Vāgdhenu chanting service is temporarily unavailable.',
      503,
      'AI_SERVICE_UNAVAILABLE'
    );
  }
}

router.get('/health', (req, res) => {
  return proxyToAi(req, res, '/ai/health', 'GET');
});

// Require signed-in user for scripture translation and Vāgdhenu Sanskrit chanting endpoints
router.use(authenticate);

router.get('/languages', (req, res) => {
  return proxyToAi(req, res, '/ai/languages', 'GET');
});

router.get('/quota', async (req, res, next) => {
  try {
    const entitlement = await resolveUserEntitlement(req.user);
    return successResponse(res, buildQuotaPayload(entitlement), 'AI translation quota retrieved.');
  } catch (error) {
    next(error);
  }
});

router.post('/translate-passage', aiReaderLimiter, async (req, res) => {
  if (!req.body || !req.body.targetLanguage || typeof req.body.targetLanguage !== 'string') {
    return errorResponse(res, 'Parameter "targetLanguage" (e.g., hi, te, ta, kn, ml, bn) is required.', 400, 'INVALID_TARGET_LANGUAGE');
  }

  let entitlement;
  try {
    entitlement = await resolveUserEntitlement(req.user);
  } catch (err) {
    return errorResponse(res, 'Could not verify subscription entitlement.', 500, 'ENTITLEMENT_CHECK_FAILED');
  }

  const forwardedBody = { ...req.body, tier: entitlement.isPro ? 'pro' : 'free' };
  const quotaKey = buildAiTranslationQuotaKey(req.body);
  if (entitlement.isPro) {
    try {
      const { ok, status, data } = await callAiJson(req, '/ai/translate-passage', 'POST', forwardedBody, 75000);
      if (ok && data && typeof data.data === 'object' && data.data !== null) {
        await saveStoredUserTranslation(req.user._id, quotaKey, data.data, req.body?.chapterId);
        data.data.quota = buildQuotaPayload(entitlement);
      }
      return res.status(status).json(data);
    } catch (err) {
      console.warn('[AI Proxy Notice] Unavailable at /ai/translate-passage:', err.message);
      return errorResponse(res, 'AI translation service is temporarily unavailable. Please retry in a moment.', 503, 'AI_SERVICE_UNAVAILABLE');
    }
  }

  const storedExisting = await UserAiTranslation.findOne({ userId: req.user._id, quotaKey }).lean();
  if (storedExisting && storedExisting.translatedText) {
    return res.status(200).json({
      success: true,
      data: {
        ...storedExisting,
        cached: true,
        quota: buildQuotaPayload(entitlement),
      },
    });
  }

  const reservation = await reserveFreeAiTranslationSlots(req.user._id, [quotaKey], entitlement.quotaDateKey);
  if (!reservation.allowed) {
    return errorResponse(
      res,
      'Daily limit reached (3/3 used).',
      403,
      'AI_DAILY_LIMIT_REACHED',
      { quota: buildQuotaPayload(reservation) }
    );
  }

  try {
    const { ok, status, data } = await callAiJson(req, '/ai/translate-passage', 'POST', forwardedBody, 75000);
    if (!ok) {
      await releaseFreeAiTranslationSlots(req.user._id, reservation.newlyReservedKeys, reservation.quotaDateKey);
      return res.status(status).json(data);
    }
    if (data && typeof data.data === 'object' && data.data !== null) {
      await saveStoredUserTranslation(req.user._id, quotaKey, data.data, req.body?.chapterId);
      data.data.quota = buildQuotaPayload(reservation);
    }
    return res.status(status).json(data);
  } catch (err) {
    await releaseFreeAiTranslationSlots(req.user._id, reservation.newlyReservedKeys, reservation.quotaDateKey);
    console.warn('[AI Proxy Notice] Unavailable at /ai/translate-passage:', err.message);
    return errorResponse(res, 'AI translation service is temporarily unavailable. Your daily quota was preserved.', 503, 'AI_SERVICE_UNAVAILABLE');
  }
});

router.get('/stored-translations', async (req, res, next) => {
  try {
    const targetLanguage = String(req.query.targetLanguage || '')
      .trim()
      .toLowerCase();
    const chapterId = String(req.query.chapterId || '').trim();
    const rawPassageIds = String(req.query.passageIds || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);

    if (!targetLanguage) {
      return errorResponse(res, 'Query parameter "targetLanguage" is required.', 400, 'INVALID_TARGET_LANGUAGE');
    }

    const entitlement = await resolveUserEntitlement(req.user);

    let chapterPassages = [];
    if (chapterId) {
      chapterPassages = await Passage.find({ chapterId, status: 'PUBLISHED' })
        .select('_id chapterId displayReference sanskritText')
        .lean();
    } else if (rawPassageIds.length > 0) {
      const validIds = rawPassageIds.filter((id) => /^[0-9a-fA-F]{24}$/.test(id));
      if (validIds.length > 0) {
        chapterPassages = await Passage.find({ _id: { $in: validIds }, status: 'PUBLISHED' })
          .select('_id chapterId displayReference sanskritText')
          .lean();
      }
    }

    const targetPassageIds = Array.from(
      new Set([...rawPassageIds, ...chapterPassages.map((p) => String(p._id))])
    );
    const targetRefs = Array.from(
      new Set(chapterPassages.map((p) => p.displayReference).filter(Boolean))
    );

    const orClauses = [];
    if (chapterId) orClauses.push({ chapterId });
    if (targetPassageIds.length > 0) orClauses.push({ passageId: { $in: targetPassageIds } });
    if (targetRefs.length > 0) orClauses.push({ displayReference: { $in: targetRefs } });

    const stored =
      orClauses.length > 0
        ? await UserAiTranslation.find({
            userId: req.user._id,
            language: targetLanguage,
            $or: orClauses,
          }).lean()
        : [];

    // Backfill any already-paid daily quota keys for this chapter if they were generated prior to storage
    const storedPidSet = new Set(stored.map((item) => String(item.passageId)));
    const storedRefSet = new Set(stored.map((item) => String(item.displayReference || '')).filter(Boolean));
    const todayPaidKeys =
      req.user.aiTranslationUsage?.dateKey === entitlement.quotaDateKey
        ? new Set(req.user.aiTranslationUsage.verseKeys || [])
        : new Set();

    const toHeal = chapterPassages.filter((p) => {
      const pid = String(p._id);
      const ref = String(p.displayReference || '');
      if (storedPidSet.has(pid) || (ref && storedRefSet.has(ref))) return false;
      return (
        todayPaidKeys.has(`${pid}:${targetLanguage}`) ||
        (ref && todayPaidKeys.has(`${ref}:${targetLanguage}`))
      );
    });

    if (toHeal.length > 0) {
      try {
        const { ok, data } = await callAiJson(
          req,
          '/ai/translate-batch',
          'POST',
          {
            targetLanguage,
            forceAi: true,
            tier: entitlement.isPro ? 'pro' : 'free',
            items: toHeal.map((p) => ({
              passageId: String(p._id),
              reference: p.displayReference,
              displayReference: p.displayReference,
              sanskritText: p.sanskritText,
            })),
          },
          45000
        );
        if (ok && Array.isArray(data?.data)) {
          for (const item of data.data) {
            if (!item?.translatedText) continue;
            const qKey = buildAiTranslationQuotaKey({
              passageId: item.passageId,
              displayReference: item.displayReference,
              targetLanguage,
            });
            await saveStoredUserTranslation(req.user._id, qKey, item, chapterId);
            stored.push({ ...item, cached: true });
          }
        }
      } catch (healErr) {
        console.warn('[Stored Translation Heal Notice]:', healErr.message);
      }
    }

    return successResponse(
      res,
      stored.map((item) => ({ ...item, cached: true })),
      'Stored translations retrieved.',
      200,
      { quota: buildQuotaPayload(entitlement) }
    );
  } catch (error) {
    next(error);
  }
});

router.post('/translate-batch', aiReaderLimiter, async (req, res) => {
  if (!req.body || !req.body.targetLanguage || !Array.isArray(req.body.items)) {
    return errorResponse(res, 'Parameters "targetLanguage" and "items" array are required.', 400, 'INVALID_BATCH_TRANSLATE');
  }
  if (req.body.items.length === 0 || req.body.items.length > 50) {
    return errorResponse(res, 'Parameter "items" must contain between 1 and 50 items per request.', 400, 'INVALID_BATCH_SIZE');
  }

  let entitlement;
  try {
    entitlement = await resolveUserEntitlement(req.user);
  } catch {
    return errorResponse(res, 'Could not verify subscription entitlement.', 500, 'ENTITLEMENT_CHECK_FAILED');
  }

  const isEnChapterSummary =
    req.body.mode === 'summary' &&
    String(req.body.targetLanguage || '').trim().toLowerCase() === 'en' &&
    req.body.items.length > 0 &&
    req.body.items.every((it) => String(it?.passageId || '').startsWith('chapter-summary:'));

  const forwardedBody = { ...req.body, tier: entitlement.isPro ? 'pro' : 'free' };
  if (entitlement.isPro || isEnChapterSummary) {
    try {
      const { ok, status, data } = await callAiJson(req, '/ai/translate-batch', 'POST', forwardedBody, 90000);
      if (ok && data && typeof data === 'object') {
        data.quota = buildQuotaPayload(entitlement);
      }
      return res.status(status).json(data);
    } catch (err) {
      console.warn('[AI Proxy Notice] Unavailable at /ai/translate-batch:', err.message);
      return errorResponse(res, 'AI translation service is temporarily unavailable. Please retry in a moment.', 503, 'AI_SERVICE_UNAVAILABLE');
    }
  }

  const quotaKeys = req.body.items.map((item) =>
    buildAiTranslationQuotaKey({ ...item, targetLanguage: req.body.targetLanguage })
  );
  const reservation = await reserveFreeAiTranslationSlots(req.user._id, quotaKeys, entitlement.quotaDateKey);
  if (!reservation.allowed) {
    return errorResponse(
      res,
      reservation.remaining > 0
        ? `Free limit: ${reservation.remaining}/3 left today.`
        : 'Daily limit reached (3/3 used).',
      403,
      'AI_DAILY_LIMIT_REACHED',
      { quota: buildQuotaPayload(reservation) }
    );
  }

  try {
    const { ok, status, data } = await callAiJson(req, '/ai/translate-batch', 'POST', forwardedBody, 90000);
    if (!ok) {
      await releaseFreeAiTranslationSlots(req.user._id, reservation.newlyReservedKeys, reservation.quotaDateKey);
      return res.status(status).json(data);
    }
    if (data && typeof data === 'object') {
      data.quota = buildQuotaPayload(reservation);
    }
    return res.status(status).json(data);
  } catch (err) {
    await releaseFreeAiTranslationSlots(req.user._id, reservation.newlyReservedKeys, reservation.quotaDateKey);
    console.warn('[AI Proxy Notice] Unavailable at /ai/translate-batch:', err.message);
    return errorResponse(res, 'AI translation service is temporarily unavailable. Your daily quota was preserved.', 503, 'AI_SERVICE_UNAVAILABLE');
  }
});

router.get('/tts/voices', (req, res) => {
  return proxyToAi(req, res, '/ai/tts/voices', 'GET');
});

router.post('/tts/prewarm', async (req, res) => {
  const entitlement = await resolveUserEntitlement(req.user);
  if (!entitlement.chantAllowed) {
    return errorResponse(
      res,
      'Sanskrit shloka chanting is available exclusively for Pro members (Monthly Pro ₹299/mo or Annual Pro ₹2,499/yr). Upgrade to unlock chanting.',
      403,
      'PRO_REQUIRED'
    );
  }

  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (items.length === 0) {
    return res.status(200).json({ success: true, data: { alreadyCached: 0, queued: 0, total: 0 } });
  }
  return proxyToAi(
    req,
    res,
    '/ai/tts/prewarm',
    'POST',
    {
      items: items.slice(0, 30),
      lang: req.body?.lang || 'sa',
      replace: req.body?.replace !== false,
    },
    8000
  );
});

router.get('/tts', aiReaderLimiter, async (req, res) => {
  if (!req.query.text || typeof req.query.text !== 'string' || !req.query.text.trim()) {
    return errorResponse(res, 'Query parameter "text" is required for speech playback.', 400, 'INVALID_TTS_TEXT');
  }
  const entitlement = await resolveUserEntitlement(req.user);
  if (!entitlement.chantAllowed) {
    return errorResponse(
      res,
      'Sanskrit shloka chanting is available exclusively for Pro members (Monthly Pro ₹299/mo or Annual Pro ₹2,499/yr). Upgrade to listen.',
      403,
      'PRO_REQUIRED'
    );
  }
  return proxyBinaryToAi(req, res, '/ai/tts');
});

module.exports = router;
