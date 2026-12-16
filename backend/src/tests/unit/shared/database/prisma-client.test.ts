import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PrismaNeon} from '@prisma/adapter-neon';

import {PrismaClient} from '../../../../generated/prisma/client.js';
import {createPrismaClient} from '../../../../shared/database/prisma-client.js';

// Replaces the real adapter and client to avoid database connections
vi.mock('@prisma/adapter-neon', () => ({
    PrismaNeon: vi.fn(class {
        readonly type = 'mock-adapter';
    })
}));

vi.mock('../../../../generated/prisma/client.js', () => ({
    PrismaClient: vi.fn(class {
        readonly type = 'mock-client';
    })
}));

// Unit tests for Prisma client creation
describe('Prisma client', () => {

    const connectionString = 'postgresql://test:test@localhost:5432/wonder';

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('should initialize the Neon adapter with the pooled connection string', () => {
        createPrismaClient({DATABASE_URL_POOLED: connectionString});

        expect(PrismaNeon).toHaveBeenCalledTimes(1);
        expect(PrismaNeon).toHaveBeenCalledWith({connectionString});
    });

    it('should initialize and return a Prisma client using the created adapter', () => {
        const client = createPrismaClient({DATABASE_URL_POOLED: connectionString});

        const adapter = vi.mocked(PrismaNeon).mock.instances[0];

        expect(adapter).toBeDefined();
        expect(PrismaClient).toHaveBeenCalledTimes(1);
        expect(PrismaClient).toHaveBeenCalledWith({adapter});
        expect(client).toBe(vi.mocked(PrismaClient).mock.instances[0]);
    });

    it('should use the pooled connection instead of the direct connection', () => {
        createPrismaClient({
            DATABASE_URL: 'postgresql://test:test@localhost:5432/direct',
            DATABASE_URL_POOLED: connectionString
        });

        expect(PrismaNeon).toHaveBeenCalledWith({connectionString});
    });

    it.each([
        {description: 'missing', value: undefined},
        {description: 'empty', value: ''},
        {description: 'whitespace-only', value: '   '}
    ])('should reject a $description pooled connection string', ({value}) => {
        const env: NodeJS.ProcessEnv = {};

        if (value !== undefined) {
            env.DATABASE_URL_POOLED = value;
        }

        expect(() => createPrismaClient(env))
            .toThrow('Missing required environment variable: DATABASE_URL_POOLED');

        expect(PrismaNeon).not.toHaveBeenCalled();
        expect(PrismaClient).not.toHaveBeenCalled();
    });
});