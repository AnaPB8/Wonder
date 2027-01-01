import {useEffect} from 'react';
import {Navigate, Outlet, Route, Routes} from 'react-router';

import {AuthProvider} from './modules/auth/context/AuthProvider';
import {useAuth} from './modules/auth/context/auth-context';
import {LoginPage} from './modules/auth/pages/LoginPage';
import {RegisterPage} from './modules/auth/pages/RegisterPage';
import {VerifyEmailPage} from './modules/auth/pages/VerifyEmailPage';
import {ResendVerificationPage} from './modules/auth/pages/ResendVerificationPage';
import {DashboardPage} from './modules/dashboard/pages/DashboardPage';
import {TeacherRoleRequestsPage} from './modules/roles/pages/TeacherRoleRequestsPage';
import {LanguageProvider} from './shared/i18n/LanguageProvider';
import {LanguageSelector} from './shared/i18n/LanguageSelector';
import {useLanguage} from './shared/i18n/language-context';
import {ThemeProvider} from './shared/theme/ThemeProvider';
import {ThemeSelector} from './shared/theme/ThemeSelector';
import {BrandLogo} from './shared/components/BrandLogo';
import {AuthenticatedLayout} from './shared/layouts/AuthenticatedLayout';

import styles from './App.module.css';
import formStyles from './modules/auth/components/AuthForm.module.css';

// Displays preferences without authenticated navigation
function PreferencesHeader() {
    return (
        <header className={styles.header}>
            <LanguageSelector/>
            <ThemeSelector/>
        </header>
    );
}

// Provides the common layout for public routes
function PublicLayout() {
    return (
        <>
            <PreferencesHeader/>
            <Outlet/>
        </>
    );
}

// Prevents unauthenticated users from accessing protected routes
function RequireAuthentication() {

    const {state} = useAuth();

    return state.status === 'authenticated'
        ? <AuthenticatedLayout/>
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
        return (
            <>
                <PreferencesHeader/>
                <p className={styles.status} role="status">{messages.loading}</p>
            </>
        );
    }

    if (state.status === 'error') {
        return (
            <>
                <PreferencesHeader/>
                <main className={`${styles.status} ${styles.statusPanel}`}>
                    <h1 className={styles.statusLogo}>
                        <BrandLogo/>
                    </h1>

                    <p className={formStyles.error} role="alert">
                        {messages.connectionError}
                    </p>

                    <button className={formStyles.submit} type="button" onClick={retrySession}>
                        {messages.retry}
                    </button>
                </main>
            </>
        );
    }

    const authenticated = state.status === 'authenticated';

    return (
        <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace/>}/>

            <Route element={<PublicLayout/>}>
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
            </Route>

            <Route element={<RequireAuthentication/>}>
                <Route path="/dashboard" element={<DashboardPage/>}/>
                <Route path="/roles/teacher-requests" element={<TeacherRoleRequestsPage/>}/>
            </Route>

            <Route path="*" element={<Navigate to="/" replace/>}/>
        </Routes>
    );
}

// Provides the authentication, language and theme state to the application
function App() {
    return (
        <ThemeProvider>
            <LanguageProvider>
                <AuthProvider>
                    <div className={styles.app}>
                        <AppRoutes/>
                    </div>
                </AuthProvider>
            </LanguageProvider>
        </ThemeProvider>
    );
}

export default App;