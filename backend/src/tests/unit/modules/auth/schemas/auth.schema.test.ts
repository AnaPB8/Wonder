import { describe, expect, it } from 'vitest';
import {
    registerSchema,
    loginSchema,
    verifyEmailSchema
} from '../../../../../modules/auth/schemas/auth.schema.js';

// Valid base inputs
const validRegisterInput = {
    username: 'student_01',
    email: 'student@example.com',
    password: 'a-valid-password-123',
    institutionId: '550e8400-e29b-41d4-a716-446655440000',
    registrationIntent: 'STUDENT',
    academicIdentifier: 'UO123456',
    locale: 'es'
};

const validLoginInput = {
    username: 'student_01',
    password: 'a-valid-password-123'
};

// Invalid usernames shared by registration and login
const invalidUsernames = [
    '', '     ', 'ab', 'a'.repeat(31),
    'student name', 'student-name', 'student.name',
    'student@name', 'student\tname', 'estudianteñ', '学生'
];

// Object wrappers prevent arrays from being treated as test arguments
const invalidObjectInputs = [
    { input: null },
    { input: undefined },
    { input: '' },
    { input: 123 },
    { input: [] }
];

describe('registerSchema', () => {

    describe('Valid registration', () => {

        it('should accept valid registration data', () => {
            expect(registerSchema.parse(validRegisterInput)).toEqual(validRegisterInput);
        });

        it('should accept teacher applicant registration without an academic identifier', () => {
            const result = registerSchema.parse({
                ...validRegisterInput, registrationIntent: 'TEACHER_APPLICANT', academicIdentifier: undefined
            });

            expect(result.registrationIntent).toBe('TEACHER_APPLICANT');
            expect(result.academicIdentifier).toBeUndefined();
        });

        it('should accept teacher applicant registration with an academic identifier', () => {
            const result = registerSchema.parse({
                ...validRegisterInput, registrationIntent: 'TEACHER_APPLICANT',
                academicIdentifier: '  uo123456  '
            });

            expect(result.registrationIntent).toBe('TEACHER_APPLICANT');
            expect(result.academicIdentifier).toBe('UO123456');
        });

        it('should reject an empty registration object', () => {
            expect(registerSchema.safeParse({}).success).toBe(false);
        });

        it.each(['username', 'email', 'password', 'institutionId', 'registrationIntent', 'academicIdentifier'])(
            'should reject registration without %s', field => {
                expect(registerSchema.safeParse({
                    ...validRegisterInput, [field]: undefined
                }).success).toBe(false);
            }
        );

    });

    describe('Registration intent validation', () => {

        it.each(['TEACHER', 'ADMIN', 'UNKNOWN', '', null])(
            'should reject invalid registration intent: %s', registrationIntent => {
                expect(registerSchema.safeParse({
                    ...validRegisterInput, registrationIntent
                }).success).toBe(false);
            }
        );
    });

    describe('Username validation', () => {

        // Character restrictions and length boundaries
        it.each(['abc', 'a'.repeat(30), 'student_123'])(
            'should accept valid username: %s', username => {
                expect(registerSchema.safeParse({
                    ...validRegisterInput, username
                }).success).toBe(true);
            }
        );

        it.each(invalidUsernames)('should reject invalid username: %s', username => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, username
            }).success).toBe(false);
        });

        // Preserves username casing while removing surrounding whitespace
        it.each([
            ['Student_01', 'Student_01'],
            ['  student_01  ', 'student_01'],
            ['  STUDENT_01  ', 'STUDENT_01']
        ])('should preserve username casing: %s', (username, expected) => {
            expect(registerSchema.parse({
                ...validRegisterInput, username
            }).username).toBe(expected);
        });

    });

    describe('Email validation', () => {

        it.each([
            'STUDENT@EXAMPLE.COM',
            '  student@example.com  ',
            '  STUDENT@EXAMPLE.COM  '
        ])('should normalize email: %s', email => {
            expect(registerSchema.parse({
                ...validRegisterInput, email
            }).email).toBe('student@example.com');
        });

        it.each([
            '', 'student', 'student@', '@example.com',
            'student example@example.com', 'student@@example.com',
            'student@example'
        ])('should reject invalid email: %s', email => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, email
            }).success).toBe(false);
        });

        // Email length boundaries
        it.each([
            [57, true],
            [58, false]
        ] as const)('should validate email length with label length %i', (length, expected) => {
            const email = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(length)}.com`;

            expect(email.length).toBe(length + 197);
            expect(registerSchema.safeParse({
                ...validRegisterInput, email
            }).success).toBe(expected);
        });

    });

    describe('Password validation', () => {

        // Length boundaries
        it.each([15, 128])('should accept password with %i characters', length => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, password: 'a'.repeat(length)
            }).success).toBe(true);
        });

        it.each([0, 14, 129, 1025])('should reject password with %i characters', length => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, password: 'a'.repeat(length)
            }).success).toBe(false);
        });

        // No character composition requirements
        it.each([
            'onlylowercaseletters',
            'ONLYUPPERCASELETTERS',
            '123456789012345'
        ])('should accept password without mixed character types: %s', password => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, password
            }).success).toBe(true);
        });

        // Preserve whitespace and letter case
        it.each(['  my valid password  ', 'MyValidPasswordABC'])(
            'should preserve password: %s', password => {
                expect(registerSchema.parse({
                    ...validRegisterInput, password
                }).password).toBe(password);
            }
        );

        it('should normalize passwords using Unicode NFC', () => {
            expect(registerSchema.parse({
                ...validRegisterInput, password: 'e\u0301'.repeat(15)
            }).password).toBe('\u00e9'.repeat(15));
        });

        it('should check password length after normalization', () => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, password: 'e\u0301'.repeat(14)
            }).success).toBe(false);
        });

        // Count Unicode code points instead of UTF-16 code units
        it.each([15, 128])('should accept password with %i Unicode code points', length => {
            const password = '\u{1D11E}'.repeat(length);
            const result = registerSchema.parse({ ...validRegisterInput, password });

            expect(result.password).toBe(password);
            expect(Array.from(result.password).length).toBe(length);
        });

        it.each([14, 129])('should reject password with %i Unicode code points', length => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, password: '\u{1D11E}'.repeat(length)
            }).success).toBe(false);
        });

    });

    describe('Institution identifier validation', () => {

        // Only UUID format is checked, not institution existence
        it.each(['', 'institution', '123456', '550e8400-e29b-41d4-a716'])(
            'should reject invalid institution UUID: %s', institutionId => {
                expect(registerSchema.safeParse({
                    ...validRegisterInput, institutionId
                }).success).toBe(false);
            }
        );

    });

    describe('Academic identifier validation', () => {

        it.each([
            ['  uo123456  ', 'UO123456'],
            ['e\u0301', '\u00c9']
        ])('should normalize academic identifier %s to %s', (academicIdentifier, expected) => {
            expect(registerSchema.parse({
                ...validRegisterInput, academicIdentifier
            }).academicIdentifier).toBe(expected);
        });

        it.each([1, 100])('should accept academic identifier with %i characters', length => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, academicIdentifier: 'A'.repeat(length)
            }).success).toBe(true);
        });

        it.each(['', '    ', 'A'.repeat(101), null])(
            'should reject invalid academic identifier: %s', academicIdentifier => {
                expect(registerSchema.safeParse({
                    ...validRegisterInput, academicIdentifier
                }).success).toBe(false);

                expect(registerSchema.safeParse({
                    ...validRegisterInput, registrationIntent: 'TEACHER_APPLICANT', academicIdentifier
                }).success).toBe(false);
            }
        );

    });

    describe('Locale validation', () => {

        it.each(['es', 'en'])('should accept locale: %s', locale => {
            expect(registerSchema.parse({
                ...validRegisterInput, locale
            }).locale).toBe(locale);
        });

        it('should use Spanish as the default locale', () => {
            expect(registerSchema.parse({
                ...validRegisterInput, locale: undefined
            }).locale).toBe('es');
        });

        it('should reject an unsupported locale', () => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, locale: 'fr'
            }).success).toBe(false);
        });

    });

    describe('Unexpected field rejection', () => {

        // Fields managed exclusively by the backend
        it.each([
            { field: 'id', value: validRegisterInput.institutionId },
            { field: 'role', value: 'ADMIN' },
            { field: 'role', value: 'TEACHER' },
            { field: 'roles', value: ['ADMIN'] },
            { field: 'status', value: 'ACTIVE' },
            { field: 'coins', value: 999999 },
            { field: 'emailVerifiedAt', value: new Date() },
            { field: 'passwordHash', value: 'fake-hash' },
            { field: 'emailEnc', value: 'fake-encrypted-email' },
            { field: 'emailHash', value: 'fake-hash' },
            { field: 'emailHashKeyId', value: 'fake-key-id' },
            { field: 'academicIdentifierEnc', value: 'fake-encrypted-identifier' },
            { field: 'academicIdentifierHash', value: 'fake-hash' },
            { field: 'academicIdentifierHashKeyId', value: 'fake-key-id' },
            { field: 'wrappedEncryptionKey', value: 'fake-key' },
            { field: 'encryptionKeyId', value: 'fake-key-id' }
        ])('should reject unexpected field: $field', ({ field, value }) => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, [field]: value
            }).success).toBe(false);
        });

    });

    describe('Invalid input types', () => {

        it.each([
            { field: 'username', value: 123 },
            { field: 'email', value: null },
            { field: 'password', value: 123456789 },
            { field: 'institutionId', value: 123 },
            { field: 'academicIdentifier', value: 123456 },
            { field: 'locale', value: true }
        ])('should reject invalid type for $field', ({ field, value }) => {
            expect(registerSchema.safeParse({
                ...validRegisterInput, [field]: value
            }).success).toBe(false);
        });

        it.each(invalidObjectInputs)('should reject non-object input: $input', ({ input }) => {
            expect(registerSchema.safeParse(input).success).toBe(false);
        });

    });

});

describe('loginSchema', () => {

    describe('Valid login', () => {

        it('should accept valid login credentials', () => {
            expect(loginSchema.parse(validLoginInput)).toEqual(validLoginInput);
        });

        it.each(['STUDENT_01', '  student_01  ', '  STUDENT_01  '])(
            'should normalize username: %s', username => {
                expect(loginSchema.parse({
                    ...validLoginInput, username
                }).username).toBe('student_01');
            }
        );

        // Password normalization is handled by the password service
        it.each(['  MyValidPasswordABC  ', 'e\u0301'.repeat(15)])(
            'should preserve password before service-level normalization: %s', password => {
                expect(loginSchema.parse({
                    ...validLoginInput, password
                }).password).toBe(password);
            }
        );

        // Login is independent of the current registration length policy
        it.each([1, 5, 129, 1024])('should accept login password with %i characters', length => {
            expect(loginSchema.safeParse({
                ...validLoginInput, password: 'a'.repeat(length)
            }).success).toBe(true);
        });

    });

    describe('Invalid login', () => {

        it.each(invalidUsernames)('should reject invalid username: %s', username => {
            expect(loginSchema.safeParse({
                ...validLoginInput, username
            }).success).toBe(false);
        });

        it.each([0, 1025])('should reject login password with %i characters', length => {
            expect(loginSchema.safeParse({
                ...validLoginInput, password: 'a'.repeat(length)
            }).success).toBe(false);
        });

        it.each(['username', 'password'])('should reject login without %s', field => {
            expect(loginSchema.safeParse({
                ...validLoginInput, [field]: undefined
            }).success).toBe(false);
        });

        it.each(['username', 'password'])('should reject non-string %s', field => {
            expect(loginSchema.safeParse({
                ...validLoginInput, [field]: 123
            }).success).toBe(false);
        });

        it.each(invalidObjectInputs)('should reject non-object input: $input', ({ input }) => {
            expect(loginSchema.safeParse(input).success).toBe(false);
        });

    });

    describe('Unexpected field rejection', () => {

        it.each([
            { field: 'role', value: 'ADMIN' },
            { field: 'status', value: 'ACTIVE' },
            { field: 'institutionId', value: validRegisterInput.institutionId },
            { field: 'email', value: validRegisterInput.email },
            { field: 'userId', value: validRegisterInput.institutionId }
        ])('should reject unexpected field: $field', ({ field, value }) => {
            expect(loginSchema.safeParse({
                ...validLoginInput, [field]: value
            }).success).toBe(false);
        });

    });

});

describe('verifyEmailSchema', () => {

    const validInput = {
        token: Buffer.alloc(32, 1).toString('base64url'),
        password: 'a-valid-password-123'
    };

    describe('Valid verification', () => {

        it('should accept valid email verification data', () => {
            expect(verifyEmailSchema.parse(validInput)).toEqual(validInput);
        });

        // Password normalization is handled by the password service
        it.each(['  MyValidPasswordABC  ', 'e\u0301'.repeat(15)])(
            'should preserve password before service-level normalization: %s', password => {
                expect(verifyEmailSchema.parse({
                    ...validInput, password
                }).password).toBe(password);
            }
        );

        it.each([1, 5, 129, 1024])('should accept password with %i characters', length => {
            expect(verifyEmailSchema.safeParse({
                ...validInput, password: 'a'.repeat(length)
            }).success).toBe(true);
        });
    });

    describe('Token validation', () => {

        const invalidTokens = [
            { description: 'empty', token: '' },
            { description: 'too short', token: validInput.token.slice(1) },
            { description: 'too long', token: `${validInput.token}A` },
            { description: 'padded', token: `${validInput.token}=` },
            { description: 'with invalid characters', token: `${validInput.token.slice(0, -1)}+` },
            { description: 'with whitespace', token: ` ${validInput.token.slice(1)}` }
        ];

        it.each(invalidTokens)('should reject an invalid token: $description', ({ token }) => {
            expect(verifyEmailSchema.safeParse({
                ...validInput, token
            }).success).toBe(false);
        });
    });

    describe('Invalid verification', () => {

        it.each([0, 1025])('should reject password with %i characters', length => {
            expect(verifyEmailSchema.safeParse({
                ...validInput, password: 'a'.repeat(length)
            }).success).toBe(false);
        });

        it.each(['token', 'password'])('should reject verification without %s', field => {
            expect(verifyEmailSchema.safeParse({
                ...validInput, [field]: undefined
            }).success).toBe(false);
        });

        it.each(['token', 'password'])('should reject non-string %s', field => {
            expect(verifyEmailSchema.safeParse({
                ...validInput, [field]: 123
            }).success).toBe(false);
        });

        it.each(invalidObjectInputs)('should reject non-object input: $input', ({ input }) => {
            expect(verifyEmailSchema.safeParse(input).success).toBe(false);
        });
    });

    describe('Unexpected field rejection', () => {

        it.each([
            { field: 'userId', value: validRegisterInput.institutionId },
            { field: 'email', value: validRegisterInput.email },
            { field: 'username', value: validRegisterInput.username },
            { field: 'status', value: 'ACTIVE' },
            { field: 'emailVerifiedAt', value: new Date() }
        ])('should reject unexpected field: $field', ({ field, value }) => {
            expect(verifyEmailSchema.safeParse({
                ...validInput, [field]: value
            }).success).toBe(false);
        });
    });
});
