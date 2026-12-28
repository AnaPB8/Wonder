import {useLayoutEffect, useMemo, useState, type ReactNode} from 'react';

import {ThemeContext, type ThemePreference} from './theme-context';

const STORAGE_KEY = 'wonder.theme';

// Restores the theme preference from browser storage
function getInitialPreference(): ThemePreference {

    try {
        const preference = window.localStorage.getItem(STORAGE_KEY);

        if (preference === 'light' || preference === 'dark' || preference === 'system') {
            return preference;
        }
    } catch {
        // Browser storage may be unavailable
    }

    return 'system';
}

// Manages the theme preference and applies the corresponding visual theme
export function ThemeProvider({children}: {readonly children: ReactNode}) {

    const [preference, setPreference] = useState<ThemePreference>(getInitialPreference);

    useLayoutEffect(() => {

        const mediaQuery = typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-color-scheme: dark)')
            : null;

        function applyTheme() {
            const theme = preference === 'system'
                ? mediaQuery?.matches ? 'dark' : 'light'
                : preference;

            document.documentElement.dataset.theme = theme;
        }

        applyTheme();

        try {
            window.localStorage.setItem(STORAGE_KEY, preference);
        } catch {
            // The theme remains available for the current browser session
        }

        if (preference === 'system') {
            mediaQuery?.addEventListener?.('change', applyTheme);
        }

        return () => {
            mediaQuery?.removeEventListener?.('change', applyTheme);
            delete document.documentElement.dataset.theme;
        };

    }, [preference]);

    const value = useMemo(() => ({preference, setPreference}), [preference]);

    return (
        <ThemeContext.Provider value={value}>
            {children}
        </ThemeContext.Provider>
    );
}