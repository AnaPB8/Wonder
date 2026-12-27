import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';

import {ThemeProvider} from '../../../shared/theme/ThemeProvider';
import {ThemeSelector} from '../../../shared/theme/ThemeSelector';
import {LanguageProvider} from '../../../shared/i18n/LanguageProvider';
import {LanguageSelector} from '../../../shared/i18n/LanguageSelector';

const STORAGE_KEY = 'wonder.theme';

let systemDark = false;

const listeners = new Set<() => void>();

const addListener = vi.fn((_event: string, listener: () => void) => {
    listeners.add(listener);
});

const removeListener = vi.fn((_event: string, listener: () => void) => {
    listeners.delete(listener);
});

// Simulates the operating system color scheme
const matchMediaMock = vi.fn((media: string) => ({
    media,
    get matches() {
        return systemDark;
    },
    addEventListener: addListener,
    removeEventListener: removeListener
}));

beforeEach(() => {
    localStorage.clear();

    systemDark = false;
    listeners.clear();

    addListener.mockClear();
    removeListener.mockClear();
    matchMediaMock.mockClear();

    vi.stubGlobal('matchMedia', matchMediaMock);

    document.documentElement.lang = 'es';
    delete document.documentElement.dataset.theme;
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();

    localStorage.clear();
    document.documentElement.lang = 'es';
    delete document.documentElement.dataset.theme;
});

// Renders the preference selectors with their actual providers
function renderPreferences() {
    return render(
        <ThemeProvider>
            <LanguageProvider>
                <LanguageSelector/>
                <ThemeSelector/>
            </LanguageProvider>
        </ThemeProvider>
    );
}

// Simulates a change in the operating system theme
function changeSystemTheme(dark: boolean) {
    act(() => {
        systemDark = dark;
        listeners.forEach(listener => listener());
    });
}

describe('Theme management', () => {

    describe('Theme initialization', () => {

        it.each([
            {stored: null, dark: false, preference: 'system', theme: 'light'},
            {stored: null, dark: true, preference: 'system', theme: 'dark'},
            {stored: 'light', dark: true, preference: 'light', theme: 'light'},
            {stored: 'dark', dark: false, preference: 'dark', theme: 'dark'},
            {stored: 'system', dark: false, preference: 'system', theme: 'light'},
            {stored: 'system', dark: true, preference: 'system', theme: 'dark'},
            {stored: 'invalid', dark: false, preference: 'system', theme: 'light'},
            {stored: '', dark: true, preference: 'system', theme: 'dark'}
        ])('should initialize $stored as $theme with system dark=$dark', ({
            stored, dark, preference, theme
        }) => {

            systemDark = dark;

            if (stored !== null) {
                localStorage.setItem(STORAGE_KEY, stored);
            }

            renderPreferences();

            expect(document.documentElement).toHaveAttribute('data-theme', theme);
            expect(screen.getByLabelText('Tema')).toHaveValue(preference);
            expect(localStorage.getItem(STORAGE_KEY)).toBe(preference);
        });

        it('should default to the light theme when media queries are unavailable', () => {
            vi.stubGlobal('matchMedia', undefined);

            renderPreferences();

            expect(document.documentElement).toHaveAttribute('data-theme', 'light');
            expect(screen.getByLabelText('Tema')).toHaveValue('system');
        });
    });

    describe('Theme selection and persistence', () => {

        it.each([
            {initial: 'dark', selected: 'light', dark: true, expected: 'light'},
            {initial: 'light', selected: 'dark', dark: false, expected: 'dark'},
            {initial: 'light', selected: 'system', dark: true, expected: 'dark'}
        ])('should select and persist the $selected theme', ({
            initial, selected, dark, expected
        }) => {

            systemDark = dark;
            localStorage.setItem(STORAGE_KEY, initial);

            const view = renderPreferences();

            fireEvent.change(screen.getByLabelText('Tema'), {
                target: {value: selected}
            });

            expect(document.documentElement).toHaveAttribute('data-theme', expected);
            expect(localStorage.getItem(STORAGE_KEY)).toBe(selected);

            view.unmount();
            renderPreferences();

            expect(screen.getByLabelText('Tema')).toHaveValue(selected);
            expect(document.documentElement).toHaveAttribute('data-theme', expected);
        });

        it('should continue working when browser storage is unavailable', () => {

            const getItem = Storage.prototype.getItem;
            const setItem = Storage.prototype.setItem;

            vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (
                this: Storage, key: string
            ) {
                if (key === STORAGE_KEY) {
                    throw new Error('Storage unavailable');
                }

                return getItem.call(this, key);
            });

            vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
                this: Storage, key: string, value: string
            ) {
                if (key === STORAGE_KEY) {
                    throw new Error('Storage unavailable');
                }

                setItem.call(this, key, value);
            });

            renderPreferences();

            expect(screen.getByLabelText('Tema')).toHaveValue('system');

            fireEvent.change(screen.getByLabelText('Tema'), {
                target: {value: 'dark'}
            });

            expect(screen.getByLabelText('Tema')).toHaveValue('dark');
            expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
        });
    });

    describe('System theme synchronization', () => {

        it('should follow operating system changes when the system preference is selected', () => {
            renderPreferences();

            expect(document.documentElement).toHaveAttribute('data-theme', 'light');

            changeSystemTheme(true);

            expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
            expect(screen.getByLabelText('Tema')).toHaveValue('system');
            expect(localStorage.getItem(STORAGE_KEY)).toBe('system');

            changeSystemTheme(false);

            expect(document.documentElement).toHaveAttribute('data-theme', 'light');
        });

        it.each(['light', 'dark'])(
            'should ignore operating system changes when %s is selected',
            preference => {

                localStorage.setItem(STORAGE_KEY, preference);
                renderPreferences();

                changeSystemTheme(true);
                expect(document.documentElement).toHaveAttribute('data-theme', preference);

                changeSystemTheme(false);
                expect(document.documentElement).toHaveAttribute('data-theme', preference);

                expect(listeners.size).toBe(0);
            }
        );

        it('should remove and restore the system listener when changing preferences', () => {
            renderPreferences();

            expect(listeners.size).toBe(1);

            fireEvent.change(screen.getByLabelText('Tema'), {
                target: {value: 'light'}
            });

            expect(listeners.size).toBe(0);

            changeSystemTheme(true);

            expect(document.documentElement).toHaveAttribute('data-theme', 'light');

            fireEvent.change(screen.getByLabelText('Tema'), {
                target: {value: 'system'}
            });

            expect(listeners.size).toBe(1);
            expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
        });

        it('should remove the system listener and theme attribute on unmount', () => {
            const view = renderPreferences();

            expect(listeners.size).toBe(1);

            view.unmount();

            expect(listeners.size).toBe(0);
            expect(document.documentElement).not.toHaveAttribute('data-theme');
        });
    });

    describe('Theme internationalization', () => {

        it('should translate the selector without changing the selected theme', () => {
            localStorage.setItem(STORAGE_KEY, 'dark');

            renderPreferences();

            fireEvent.change(screen.getByLabelText('Idioma de la interfaz'), {
                target: {value: 'en'}
            });

            expect(screen.getByLabelText('Theme')).toHaveValue('dark');
            expect(screen.getByRole('option', {name: 'Light'})).toBeInTheDocument();
            expect(screen.getByRole('option', {name: 'Dark'})).toBeInTheDocument();
            expect(screen.getByRole('option', {name: 'System'})).toBeInTheDocument();

            expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
            expect(localStorage.getItem(STORAGE_KEY)).toBe('dark');
        });
    });
});