import {type ReactNode} from 'react';

import {BrandLogo} from '../../../shared/components/BrandLogo';

import styles from './AuthLayout.module.css';

interface AuthLayoutProps {
    readonly title: string;
    readonly children: ReactNode;
}

// Provides a consistent layout for authentication pages
export function AuthLayout({title, children}: AuthLayoutProps) {
    return (
        <main className={styles.layout} aria-labelledby="auth-page-title">
            <div className={styles.brand}>
                <h1 className={styles.logoContainer}>
                    <BrandLogo className={styles.logo}/>
                </h1>
            </div>

            <section className={styles.content}>
                <h2 id="auth-page-title" className={styles.title}>
                    {title}
                </h2>

                {children}
            </section>
        </main>
    );
}