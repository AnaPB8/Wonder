import {useLanguage} from './language-context';

// Allows the user to change the interface language
export function LanguageSelector() {

    const {locale, setLocale, messages} = useLanguage();

    return (
        <div>
            <label htmlFor="interface-language">{messages.language}</label>
            <select
                id="interface-language"
                value={locale}
                onChange={event => setLocale(event.target.value === 'en' ? 'en' : 'es')}
            >
                <option value="es" lang="es">Español</option>
                <option value="en" lang="en">English</option>
            </select>
        </div>
    );
}