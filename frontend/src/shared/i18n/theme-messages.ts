interface ThemeMessages {
    readonly theme: string;
    readonly light: string;
    readonly dark: string;
    readonly system: string;
}

export const themeMessages = {
    en: {
        theme: 'Theme',
        light: 'Light',
        dark: 'Dark',
        system: 'System'
    },
    es: {
        theme: 'Tema',
        light: 'Claro',
        dark: 'Oscuro',
        system: 'Sistema'
    }
} satisfies Record<'en' | 'es', ThemeMessages>;