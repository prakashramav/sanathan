const { z } = require('zod');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
  preferredLanguage: z.enum(['sa', 'te', 'hi', 'en']).optional().default('en'),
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
      preferredLanguage: z.enum(['sa', 'te', 'hi', 'en']).optional(),
      scriptPreference: z.enum(['devanagari', 'iast', 'telugu']).optional(),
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
