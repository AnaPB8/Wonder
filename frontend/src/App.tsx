import {Navigate, Outlet, Route, Routes} from 'react-router';

import {AuthProvider} from './modules/auth/context/AuthProvider';
import {useAuth} from './modules/auth/context/auth-context';
import {LoginPage} from './modules/auth/pages/LoginPage';
import {DashboardPage} from './modules/auth/pages/DashboardPage';

// Provides authentication state to the application
function App() {

    return (
        <AuthProvider>
            <AppRoutes />
        </AuthProvider>
    );
}

// Configures application routes according to the authentication state
function AppRoutes() {

    const {state, retrySession} = useAuth();

    if (state.status === 'loading') {
        return <p role="status">Cargando Wonder...</p>;
    }

    if (state.status === 'error') {
        return (
            <main>

                <p role="alert">
                    No se ha podido conectar con Wonder.
                </p>

                <button type="button" onClick={retrySession}>
                    Reintentar
                </button>

            </main>
        );
    }

    return (
        <Routes>

            <Route
                path="/"
                element={<Navigate to="/dashboard" replace />}
            />

            <Route
                path="/login"
                element={
                    state.status === 'authenticated'
                        ? <Navigate to="/dashboard" replace />
                        : <LoginPage />
                }
            />

            <Route element={<RequireAuthentication />}>

                <Route
                    path="/dashboard"
                    element={<DashboardPage />}
                />

            </Route>

            <Route
                path="*"
                element={<Navigate to="/" replace />}
            />

        </Routes>
    );
}

// Prevents unauthenticated users from accessing protected routes
function RequireAuthentication() {

    const {state} = useAuth();

    if (state.status !== 'authenticated') {
        return <Navigate to="/login" replace />;
    }

    return <Outlet />;
}

export default App;