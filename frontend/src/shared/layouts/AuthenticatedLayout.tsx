import {Outlet} from 'react-router';

import {Navbar} from '../components/Navbar';

// Provides the common layout for authenticated routes
export function AuthenticatedLayout() {
    return (
        <>
            <Navbar/>
            <Outlet/>
        </>
    );
}
