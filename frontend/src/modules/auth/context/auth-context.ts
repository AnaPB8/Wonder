import {createContext, useContext} from 'react';

import {type LoginInput, type SessionUser} from '../api/auth.api';

export type AuthState =
    | {status: 'loading'}
    | {status: 'anonymous'}
    | {status: 'authenticated'; user: SessionUser}
    | {status: 'error'};

interface AuthContextValue {
    readonly state: AuthState;
    readonly signIn: (input: LoginInput) => Promise<void>;
    readonly signOut: () => Promise<void>;
    readonly retrySession: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

// Provides access to the shared authentication state
export function useAuth(): AuthContextValue {

    const context = useContext(AuthContext);

    if (context === null) {
        throw new Error('useAuth must be used within AuthProvider');
    }

    return context;
}