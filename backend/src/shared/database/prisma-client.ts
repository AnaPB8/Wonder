import {PrismaNeon} from '@prisma/adapter-neon';
import {PrismaClient} from '../../generated/prisma/client.js';

// Creates the Prisma client using Neon's pooled connection
export function createPrismaClient(env: NodeJS.ProcessEnv): PrismaClient {

    const connectionString = env.DATABASE_URL_POOLED;

    if (connectionString === undefined || connectionString.trim().length === 0) {
        throw new Error('Missing required environment variable: DATABASE_URL_POOLED');
    }

    const adapter = new PrismaNeon({connectionString});

    return new PrismaClient({adapter});
}