import {useTheme} from './theme-context';
import {useLanguage} from '../i18n/language-context';
import {themeMessages} from '../i18n/theme-messages';
import {PreferenceSelector} from '../components/PreferenceSelector';

// Displays the available application themes
export function ThemeSelector() {

    const {locale} = useLanguage();
    const {preference, setPreference} = useTheme();
    const messages = themeMessages[locale];

    const symbol = preference === 'light'
        ? '☀'
        : preference === 'dark' ? '☾' : '◐';

    return (
        <PreferenceSelector
            id="theme"
            label={messages.theme}
            symbol={symbol}
            value={preference}
            onChange={value => {
                if (value === 'light' || value === 'dark' || value === 'system') {
                    setPreference(value);
                }
            }}
        >
            <option value="light">{messages.light}</option>
            <option value="dark">{messages.dark}</option>
            <option value="system">{messages.system}</option>
        </PreferenceSelector>
    );
}