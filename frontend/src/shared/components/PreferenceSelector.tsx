import {type ReactNode} from 'react';

import styles from './PreferenceSelector.module.css';

interface PreferenceSelectorProps {
    readonly id: string;
    readonly label: string;
    readonly symbol: string;
    readonly value: string;
    readonly onChange: (value: string) => void;
    readonly children: ReactNode;
}

// Displays a compact and accessible preference selector
export function PreferenceSelector({
    id, label, symbol, value, onChange, children
}: PreferenceSelectorProps) {

    return (
        <label className={styles.control} htmlFor={id}>
            <span className={styles.symbol} aria-hidden="true">
                {symbol}
            </span>

            <select
                id={id}
                className={styles.select}
                aria-label={label}
                title={label}
                value={value}
                onChange={event => onChange(event.target.value)}
            >
                {children}
            </select>
        </label>
    );
}