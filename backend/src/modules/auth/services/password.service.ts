import * as argon2 from 'argon2';

// Password hashing configuration for Argon2id algorithm
const PASSWORD_HASH_OPTIONS = {
    type: argon2.argon2id, // Argon2 variant
    memoryCost: 65536,     // Memory usage (64 MiB)
    timeCost: 3,           // Number of iterations
    parallelism: 1,        // Number of parallel lanes
    hashLength: 32         // Hash length in bytes
} as const;

// Normalizes equivalent Unicode representations
function normalizePassword(password: string): string {
    return password.normalize('NFC');
}

// Generates a password hash using a random salt
// and the previous configuration
export async function hashPassword(password: string): Promise<string> {
    return argon2.hash(
        normalizePassword(password),
        PASSWORD_HASH_OPTIONS
    );
}

// Checks whether a password matches its stored hash
export async function verifyPassword(
    password: string,
    passwordHash: string
): Promise<boolean> {
    return argon2.verify(
        passwordHash,
        normalizePassword(password)
    );
}