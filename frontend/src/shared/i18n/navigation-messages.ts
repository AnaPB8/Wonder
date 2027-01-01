import {type Locale} from './messages';

const es = {
    mainNavigation: 'Navegación principal',
    home: 'Inicio',
    profileMenu: 'Menú de perfil'
};

const en: typeof es = {
    mainNavigation: 'Main navigation',
    home: 'Home',
    profileMenu: 'Profile menu'
};

export const navigationMessages: Record<Locale, typeof es> = {es, en};
