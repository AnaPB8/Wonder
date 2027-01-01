import {useEffect, useRef, useState} from 'react';
import {Link, NavLink} from 'react-router';

import {useAuth} from '../../modules/auth/context/auth-context';
import {teacherRoleRequestMessages} from '../../modules/roles/i18n/teacher-role-request.messages';
import {useLanguage} from '../i18n/language-context';
import {navigationMessages} from '../i18n/navigation-messages.js';
import {LanguageSelector} from '../i18n/LanguageSelector';
import {ThemeSelector} from '../theme/ThemeSelector';
import {BrandLogo} from './BrandLogo';

import styles from './Navbar.module.css';

// Displays navigation and profile actions for authenticated users
export function Navbar() {

    const {state, signOut} = useAuth();
    const {locale, messages} = useLanguage();
    const navigation = navigationMessages[locale];
    const roleMessages = teacherRoleRequestMessages[locale];

    const [profileOpen, setProfileOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(false);
    const profileRef = useRef<HTMLDivElement>(null);
    const profileButtonRef = useRef<HTMLButtonElement>(null);

    // Closes the profile disclosure on outside interaction or Escape
    useEffect(() => {
        if (!profileOpen) {
            return;
        }

        function handlePointerDown(event: PointerEvent): void {
            if (event.target instanceof Node && !profileRef.current?.contains(event.target)) {
                setProfileOpen(false);
            }
        }

        function handleKeyDown(event: KeyboardEvent): void {
            if (event.key === 'Escape') {
                event.preventDefault();
                setProfileOpen(false);
                profileButtonRef.current?.focus();
            }
        }

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [profileOpen]);

    // Revokes the authenticated session without duplicating requests
    async function handleLogout(): Promise<void> {
        if (submitting) {
            return;
        }

        setSubmitting(true);
        setError(false);

        try {
            await signOut();
        } catch {
            setError(true);
        } finally {
            setSubmitting(false);
        }
    }

    if (state.status !== 'authenticated') {
        return null;
    }

    const {user} = state;

    return (
        <header className={styles.header}>
            <nav className={styles.navigation} aria-label={navigation.mainNavigation}>
                <Link className={styles.brand} to="/dashboard" onClick={() => setProfileOpen(false)}>
                    <BrandLogo/>
                </Link>

                <NavLink
                    className={styles.homeLink}
                    to="/dashboard"
                    end
                    onClick={() => setProfileOpen(false)}
                >
                    {navigation.home}
                </NavLink>

                <div className={styles.controls}>
                    <div className={styles.preferences}>
                        <LanguageSelector/>
                        <ThemeSelector/>
                    </div>

                    <div
                        className={styles.profile}
                        ref={profileRef}
                        onBlur={event => {
                            if (event.relatedTarget instanceof Node
                                && !event.currentTarget.contains(event.relatedTarget)) {
                                setProfileOpen(false);
                            }
                        }}
                    >
                        <button
                            className={styles.avatar}
                            ref={profileButtonRef}
                            type="button"
                            aria-label={navigation.profileMenu}
                            aria-expanded={profileOpen}
                            aria-controls={profileOpen ? 'profile-menu' : undefined}
                            onClick={() => setProfileOpen(open => !open)}
                        >
                            <span aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}</span>
                        </button>

                        {profileOpen && (
                            <div id="profile-menu" className={styles.profileMenu}>
                                <div className={styles.account}>
                                    <p className={styles.username}>{user.username}</p>

                                    {user.roles.length === 0 ? (
                                        <p className={styles.roleList}>{roleMessages.noRoles}</p>
                                    ) : (
                                        <ul className={styles.roleList}>
                                            {user.roles.map(role => (
                                                <li key={role}>{roleMessages.roles[role]}</li>
                                            ))}
                                        </ul>
                                    )}
                                </div>

                                <Link
                                    className={styles.menuItem}
                                    to="/roles/teacher-requests"
                                    onClick={() => setProfileOpen(false)}
                                >
                                    {roleMessages.title}
                                </Link>

                                <button
                                    className={styles.menuItem}
                                    type="button"
                                    disabled={submitting}
                                    onClick={handleLogout}
                                >
                                    {submitting ? messages.loggingOut : messages.logout}
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </nav>

            {error && (
                <p className={styles.error} role="alert">{messages.errors.logoutFailed}</p>
            )}
        </header>
    );
}
