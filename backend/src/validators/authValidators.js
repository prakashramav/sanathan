const { z } = require('zod');
const { SUPPORTED_LANGUAGES, SUPPORTED_SCRIPTS } = require('../config/languages');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
  preferredLanguage: z.enum(SUPPORTED_LANGUAGES).optional().default('en'),
  scriptPreference: z.enum(SUPPORTED_SCRIPTS).optional().default('devanagari'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  avatarUrl: z.string().url().optional().or(z.literal('')),
  preferences: z
    .object({
      preferredLanguage: z.enum(SUPPORTED_LANGUAGES).optional(),
      scriptPreference: z.enum(SUPPORTED_SCRIPTS).optional(),
      theme: z.enum(['light', 'dark', 'parchment']).optional(),
      fontSize: z.number().min(14).max(32).optional(),
      lineHeight: z.number().min(1.2).max(2.5).optional(),
    })
    .optional(),
});

module.exports = {
  registerSchema,
  loginSchema,
  updateProfileSchema,
};
