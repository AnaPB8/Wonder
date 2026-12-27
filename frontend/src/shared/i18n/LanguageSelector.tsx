import {useLanguage} from './language-context';
import {PreferenceSelector} from '../components/PreferenceSelector';

// Allows the user to change the interface language
export function LanguageSelector() {

    const {locale, setLocale, messages} = useLanguage();

    return (
        <PreferenceSelector
            id="interface-language"
            label={messages.language}
            symbol="🌐"
            value={locale}
            onChange={value => setLocale(value === 'en' ? 'en' : 'es')}
        >
            <option value="es" lang="es">Español</option>
            <option value="en" lang="en">English</option>
        </PreferenceSelector>
    );
}