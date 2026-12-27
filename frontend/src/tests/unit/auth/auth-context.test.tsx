import {describe, it, expect, vi, afterEach} from 'vitest';
import {cleanup, renderHook} from '@testing-library/react';
import {type ReactNode} from 'react';

import {AuthContext, useAuth} from '../../../modules/auth/context/auth-context';

afterEach(() => {
    cleanup();
});

describe('Authentication context', () => {

    it('should provide the authentication context to its consumers', () => {

        const context = {
            state: {status: 'anonymous' as const},
            signIn: vi.fn(async () => {}),
            signOut: vi.fn(async () => {}),
            retrySession: vi.fn()
        };

        const {result} = renderHook(() => useAuth(), {
            wrapper: ({children}: {children: ReactNode}) => (
                <AuthContext.Provider value={context}>
                    {children}
                </AuthContext.Provider>
            )
        });

        expect(result.current).toBe(context);
    });

    it('should reject context usage outside its provider', () => {

        expect(() => renderHook(() => useAuth()))
            .toThrow('useAuth must be used within AuthProvider');
    });
});