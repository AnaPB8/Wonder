import {useEffect} from 'react';
import {Navigate, Outlet, Route, Routes} from 'react-router';

import {AuthProvider} from './modules/auth/context/AuthProvider';
import {useAuth} from './modules/auth/context/auth-context';
import {LoginPage} from './modules/auth/pages/LoginPage';
import {RegisterPage} from './modules/auth/pages/RegisterPage';
import {VerifyEmailPage} from './modules/auth/pages/VerifyEmailPage';
import {ResendVerificationPage} from './modules/auth/pages/ResendVerificationPage';
import {DashboardPage} from './modules/auth/pages/DashboardPage';
import {LanguageProvider} from './shared/i18n/LanguageProvider';
import {LanguageSelector} from './shared/i18n/LanguageSelector';
import {useLanguage} from './shared/i18n/language-context';

// Prevents unauthenticated users from accessing protected routes
function RequireAuthentication() {

    const {state} = useAuth();

    return state.status === 'authenticated'
        ? <Outlet/>
        : <Navigate to="/login" replace/>;
}

// Defines the application routes according to the authentication state
function AppRoutes() {

    const {state, retrySession} = useAuth();
    const {messages, setLocale} = useLanguage();

    const accountLocale = state.status === 'authenticated' ? state.user.locale : null;
    const userId = state.status === 'authenticated' ? state.user.userId : null;

    // Restores the account language when an authenticated session becomes available
    useEffect(() => {
        if (accountLocale !== null) {
            setLocale(accountLocale);
        }
    }, [accountLocale, userId, setLocale]);

    if (state.status === 'loading') {
        return <p role="status">{messages.loading}</p>;
    }

    if (state.status === 'error') {
        return (
            <main>
                <h1>Wonder</h1>
                <p role="alert">{messages.connectionError}</p>
                <button type="button" onClick={retrySession}>
                    {messages.retry}
                </button>
            </main>
        );
    }

    const authenticated = state.status === 'authenticated';

    return (
        <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace/>}/>

            <Route
                path="/login"
                element={authenticated ? <Navigate to="/dashboard" replace/> : <LoginPage/>}
            />

            <Route
                path="/register"
                element={authenticated ? <Navigate to="/dashboard" replace/> : <RegisterPage/>}
            />

            <Route path="/verify-email" element={<VerifyEmailPage/>}/>

            <Route path="/resend-verification" element={<ResendVerificationPage/>}/>

            <Route element={<RequireAuthentication/>}>
                <Route path="/dashboard" element={<DashboardPage/>}/>
            </Route>

            <Route path="*" element={<Navigate to="/" replace/>}/>
        </Routes>
    );
}

// Provides the authentication and language state to the application
function App() {
    return (
        <LanguageProvider>
            <AuthProvider>
                <LanguageSelector/>
                <AppRoutes/>
            </AuthProvider>
        </LanguageProvider>
    );
}

export default App;