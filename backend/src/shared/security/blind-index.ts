/*
Prepares the data and delegates the calculation of the blind index to the
HMAC provider.
*/
import {type BlindIndexKeyProvider, type GeneratedBlindIndex} from './key-management.js';

// Coordinates the generation of searchable blind indexes
export class BlindIndex {

    constructor(private readonly keyProvider: BlindIndexKeyProvider) {}

    // Generates an institution-specific email address index
    async generateEmailIndex(email: string, institutionId: string,
        keyId?: string): Promise<GeneratedBlindIndex> {

        // Normalizes the email address according to Wonder's identity policy
        const normalizedEmail = email.trim().normalize('NFC').toLowerCase().normalize('NFC');

        this.validateValue(normalizedEmail);
        this.validateValue(institutionId);

        // Creates the context for the blind index
        const data = this.createContext([
            'wonder:blind-index:email:v2',
            institutionId, normalizedEmail
        ]);

        // Asks the HMAC provider to calculate the blind index
        // Returns the blind index and the identifier of the selected key
        return this.keyProvider.calculateHmac(keyId, data);
    }

    // Generates an institution-specific academic identifier index
    async generateAcademicIdentifierIndex(academicIdentifier: string,
        institutionId: string, keyId?: string): Promise<GeneratedBlindIndex> {

        // Normalizes the academic identifier according to Wonder's identity policy
        const normalizedIdentifier = academicIdentifier.trim().normalize('NFC')
            .toUpperCase().normalize('NFC');

        this.validateValue(normalizedIdentifier);
        this.validateValue(institutionId);

        // Creates the context for the blind index
        const data = this.createContext([
            'wonder:blind-index:academic-identifier:v1',
            institutionId, normalizedIdentifier
        ]);

        // Asks the HMAC provider to calculate the blind index
        // Returns the blind index and the identifier of the selected key
        return this.keyProvider.calculateHmac(keyId, data);
    }

    // Creates an unambiguous representation of the index context
    private createContext(values: string[]): Buffer {
        return Buffer.from(JSON.stringify(values), 'utf8');
    }

    // Rejects empty or whitespace-only values
    private validateValue(value: string): void {
        if (value.trim().length === 0) {
            throw new Error('Invalid blind index value');
        }
    }
}