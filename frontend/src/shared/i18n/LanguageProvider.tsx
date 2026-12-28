import {useEffect, useState, useCallback, type ReactNode} from 'react';

import {LanguageContext} from './language-context';
import {messages, type Locale} from './messages';

const LANGUAGE_KEY = 'wonder.locale';

// Restores the non-sensitive interface language preference
function getInitialLocale(): Locale {
    try {
        return localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'es';
    } catch {
        return 'es';
    }
}

// Shares translations and the interface language across the application
export function LanguageProvider({children}: {readonly children: ReactNode}) {

    const [locale, setLocaleState] = useState<Locale>(getInitialLocale);

    // Accepts only supported interface languages
    const setLocale = useCallback((value: unknown): void => {
        if (value === 'es') {
            setLocaleState('es');
        } else if (value === 'en') {
            setLocaleState('en');
        }
    }, []);

    // Updates document accessibility and persists only the language preference
    useEffect(() => {
        document.documentElement.lang = locale;

        try {
            if (locale === 'en') {
                localStorage.setItem(LANGUAGE_KEY, 'en');
            } else {
                localStorage.setItem(LANGUAGE_KEY, 'es');
            }
        } catch {
            // The interface remains usable when browser storage is unavailable
        }
    }, [locale]);

    return (
        <LanguageContext.Provider value={{locale, setLocale, messages: messages[locale]}}>
            {children}
        </LanguageContext.Provider>
    );
}