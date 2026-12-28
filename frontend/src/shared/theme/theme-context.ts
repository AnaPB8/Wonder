import {createContext, useContext} from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface ThemeContextValue {
    readonly preference: ThemePreference;
    readonly setPreference: (preference: ThemePreference) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

// Provides access to the application theme
export function useTheme(): ThemeContextValue {

    const context = useContext(ThemeContext);

    if (context === null) {
        throw new Error('useTheme must be used within ThemeProvider');
    }

    return context;
}