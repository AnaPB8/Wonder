import {describe, it, expect} from 'vitest';
import express from 'express';
import request from 'supertest';

import {type Role} from '../../generated/prisma/client.js';
import {type SessionPrincipal} from '../../modules/auth/services/session.service.js';
import {createRequireSession} from '../../modules/auth/middleware/auth-session.middleware.js';
import {createRequireAnyRole} from '../../modules/auth/middleware/auth-role.middleware.js';
import {createMockAuthDependencies} from './helpers/auth-app.js';

// Integration tests for role-based authorization
describe('Role-based authorization', () => {

    const endpoint = '/protected';

    // Example session token used only for testing
    const token = Buffer.alloc(32, 1).toString('base64url');
    const cookie = `__Host-wonder_session=${token}`;

    const user: SessionPrincipal = {
        userId: '11111111-1111-4111-8111-111111111111',
        username: 'wonder_user',
        institutionId: '22222222-2222-4222-8222-222222222222',
        locale: 'es',
        roles: ['STUDENT']
    };

    // Creates a route protected by authentication and role-based authorization
    function createProtectedApp(
        principal: SessionPrincipal | null,
        allowedRoles: readonly [Role, ...Role[]]
    ) {

        const dependencies = createMockAuthDependencies();
        dependencies.sessionService.validateSession.mockResolvedValue(principal);

        const app = express();

        app.get(
            endpoint,
            createRequireSession(
                dependencies.sessionService,
                dependencies.sessionCookie
            ),
            createRequireAnyRole(...allowedRoles),
            (_req, res) => {
                res.status(200).json({code: 'ACCESS_GRANTED'});
            }
        );

        return {app, dependencies};
    }

    describe('Authorized roles', () => {

        const authorizedCases = [
            {
                description: 'a teacher accessing a teacher-only route',
                roles: ['TEACHER'],
                allowedRoles: ['TEACHER']
            },
            {
                description: 'an administrator accessing an administrator-only route',
                roles: ['ADMIN'],
                allowedRoles: ['ADMIN']
            },
            {
                description: 'a user with multiple roles',
                roles: ['STUDENT', 'TEACHER'],
                allowedRoles: ['TEACHER']
            },
            {
                description: 'a teacher accessing a route that accepts teachers or administrators',
                roles: ['TEACHER'],
                allowedRoles: ['TEACHER', 'ADMIN']
            },
            {
                description: 'an administrator accessing a route that accepts teachers or administrators',
                roles: ['ADMIN'],
                allowedRoles: ['TEACHER', 'ADMIN']
            }
        ] as const;

        it.each(authorizedCases)('should authorize $description', async ({
            roles, allowedRoles
        }) => {

            const {app} = createProtectedApp(
                {...user, roles},
                allowedRoles
            );

            const response = await request(app)
                .get(endpoint)
                .set('Cookie', cookie);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({code: 'ACCESS_GRANTED'});
        });
    });

    describe('Unauthorized roles', () => {

        const unauthorizedCases = [
            {
                description: 'a student accessing a teacher-only route',
                roles: ['STUDENT'],
                allowedRoles: ['TEACHER']
            },
            {
                description: 'an administrator accessing a teacher-only route',
                roles: ['ADMIN'],
                allowedRoles: ['TEACHER']
            },
            {
                description: 'a teacher accessing an administrator-only route',
                roles: ['TEACHER'],
                allowedRoles: ['ADMIN']
            },
            {
                description: 'a student accessing a route that accepts teachers or administrators',
                roles: ['STUDENT'],
                allowedRoles: ['TEACHER', 'ADMIN']
            },
            {
                description: 'a user without assigned roles',
                roles: [],
                allowedRoles: ['STUDENT']
            }
        ] as const;

        it.each(unauthorizedCases)('should reject $description', async ({
            roles, allowedRoles
        }) => {

            const {app} = createProtectedApp(
                {...user, roles},
                allowedRoles
            );

            const response = await request(app)
                .get(endpoint)
                .set('Cookie', cookie);

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'INSUFFICIENT_PERMISSIONS'});
        });

        it('should ignore roles supplied by the client', async () => {
            const {app} = createProtectedApp(user, ['TEACHER']);

            const response = await request(app)
                .get(endpoint)
                .query({role: 'TEACHER'})
                .set('X-Role', 'TEACHER')
                .set('Cookie', cookie);

            expect(response.status).toBe(403);
            expect(response.body).toEqual({code: 'INSUFFICIENT_PERMISSIONS'});
        });

        it('should reject subsequent requests after a role is revoked', async () => {
            const {app, dependencies} = createProtectedApp(
                {...user, roles: ['STUDENT', 'TEACHER']},
                ['TEACHER']
            );

            const firstResponse = await request(app)
                .get(endpoint)
                .set('Cookie', cookie);

            expect(firstResponse.status).toBe(200);
            expect(firstResponse.body).toEqual({code: 'ACCESS_GRANTED'});

            dependencies.sessionService.validateSession.mockResolvedValue(user);

            const secondResponse = await request(app)
                .get(endpoint)
                .set('Cookie', cookie);

            expect(secondResponse.status).toBe(403);
            expect(secondResponse.body).toEqual({code: 'INSUFFICIENT_PERMISSIONS'});
        });
    });

    describe('Authentication requirements', () => {

        it('should reject a request without an authentication cookie', async () => {
            const {app} = createProtectedApp(user, ['STUDENT']);

            const response = await request(app).get(endpoint);

            expect(response.status).toBe(401);
            expect(response.body).toEqual({code: 'AUTHENTICATION_REQUIRED'});
        });

        it('should reject a request with an invalid session', async () => {
            const {app} = createProtectedApp(null, ['STUDENT']);

            const response = await request(app)
                .get(endpoint)
                .set('Cookie', cookie);

            expect(response.status).toBe(401);
            expect(response.body).toEqual({code: 'AUTHENTICATION_REQUIRED'});
        });

        it('should reject unauthenticated requests even without the session middleware', async () => {
            const app = express();

            app.get(
                endpoint,
                createRequireAnyRole('STUDENT'),
                (_req, res) => {
                    res.status(200).json({code: 'ACCESS_GRANTED'});
                }
            );

            const response = await request(app).get(endpoint);

            expect(response.status).toBe(401);
            expect(response.body).toEqual({code: 'AUTHENTICATION_REQUIRED'});
        });
    });
});