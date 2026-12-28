import {createContext, useContext} from 'react';

import {type Locale, type Messages} from './messages';

interface LanguageContextValue {
    readonly locale: Locale;
    readonly setLocale: (locale: Locale) => void;
    readonly messages: Messages;
}

export const LanguageContext = createContext<LanguageContextValue | null>(null);

// Provides the current interface language and its translations
export function useLanguage(): LanguageContextValue {
    const context = useContext(LanguageContext);

    if (context === null) {
        throw new Error('useLanguage must be used within LanguageProvider');
    }

    return context;
}