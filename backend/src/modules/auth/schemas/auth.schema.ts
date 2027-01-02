import { z } from 'zod';

// 3 to 30 chars, only ASCII letters, numbers and _
// no internal spaces and original casing preserved
const usernameSchema = z.string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/);

// Normalizes usernames used for authentication and rate limiting
const normalizedUsernameSchema = usernameSchema
    .transform(username => username.toLowerCase());

// Same normalization as in blind-index.ts
const emailSchema = z.string()
    .trim()
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFC')
    .max(254)
    .pipe(z.email());

// 15 to 128 Unicode code points, NFC normalization
// no requirements for uppercase, lowercase or symbols
// preserve whitespace
// case-sensitive
const passwordSchema = z.string()
    .max(1024)
    .normalize('NFC')
    .refine(password => {
        const length = Array.from(password).length;
        return length >= 15 && length <= 128;
    }, {
        message: 'The password must contain between 15 and 128 characters.'
    });

// Same normalization as in blind-index.ts
const academicIdentifierSchema = z.string()
    .trim()
    .normalize('NFC')
    .toUpperCase()
    .normalize('NFC')
    .min(1)
    .max(100);

const registrationFields = {
    username: usernameSchema,
    email: emailSchema,
    password: passwordSchema,
    institutionId: z.uuid(),
    locale: z.enum(['es', 'en']).default('es')
};

export const registerSchema = z.discriminatedUnion('registrationIntent', [
    z.strictObject({
        ...registrationFields,
        registrationIntent: z.literal('STUDENT'),
        academicIdentifier: academicIdentifierSchema
    }),
    z.strictObject({
        ...registrationFields,
        registrationIntent: z.literal('TEACHER_APPLICANT'),
        academicIdentifier: academicIdentifierSchema.optional()
    })
]);

// Registration password length policy does not apply to login
export const loginSchema = z.strictObject({
    username: normalizedUsernameSchema,
    password: z.string()
        .min(1)
        .max(1024)
});

// Resend requests require the same credentials as login requests
export const resendVerificationSchema = loginSchema;

// Validates email verification requests
export const verifyEmailSchema = z.strictObject({
    token: z.string()
        .length(43)
        .regex(/^[A-Za-z0-9_-]+$/),
    password: loginSchema.shape.password
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;