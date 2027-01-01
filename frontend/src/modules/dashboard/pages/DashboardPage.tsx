import {Navigate} from 'react-router';

import {useAuth} from '../../auth/context/auth-context';
import {useLanguage} from '../../../shared/i18n/language-context';

import styles from './DashboardPage.module.css';

// Displays the authenticated user's dashboard
export function DashboardPage() {

    const {state} = useAuth();
    const {messages} = useLanguage();

    if (state.status !== 'authenticated') {
        return <Navigate to="/login" replace/>;
    }

    return (
        <main className={styles.layout}>
            <h1 className={styles.title}>
                {messages.welcome(state.user.username)}
            </h1>
        </main>
    );
}
