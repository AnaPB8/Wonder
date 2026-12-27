import {useEffect, useState, type ReactNode} from 'react';

import {
    getSession,
    login,
    logout,
    type LoginInput
} from '../api/auth.api';

import {AuthContext, type AuthState} from './auth-context';

interface AuthProviderProps {
    readonly children: ReactNode;
}

// Manages the authentication state throughout the application
export function AuthProvider({children}: AuthProviderProps) {

    const [state, setState] = useState<AuthState>({status: 'loading'});
    const [sessionAttempt, setSessionAttempt] = useState(0);

    // Restores the existing session when the application is initialized
    useEffect(() => {

        let active = true;

        async function restoreSession(): Promise<void> {
            try {
                const user = await getSession();

                if (active) {
                    setState(user === null
                        ? {status: 'anonymous'}
                        : {status: 'authenticated', user});
                }
            } catch {
                if (active) {
                    setState({status: 'error'});
                }
            }
        }

        void restoreSession();

        // Prevents outdated requests from updating the authentication state
        return () => {
            active = false;
        };

    }, [sessionAttempt]);

    // Authenticates the user and updates the shared state
    async function signIn(input: LoginInput): Promise<void> {

        const user = await login(input);

        setState({status: 'authenticated', user});
    }

    // Revokes the session before clearing the authentication state
    async function signOut(): Promise<void> {

        await logout();

        setState({status: 'anonymous'});
    }

    // Retries session restoration after a connection failure
    function retrySession(): void {
        setState({status: 'loading'});
        setSessionAttempt(attempt => attempt + 1);
    }

    return (
        <AuthContext.Provider value={{
            state,
            signIn,
            signOut,
            retrySession
        }}>
            {children}
        </AuthContext.Provider>
    );
}