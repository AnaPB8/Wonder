import {Router} from 'express';

import {registerSchema} from '../schemas/auth.schema.js';
import {RegistrationError, type RegistrationService} from '../services/registration.service.js';

// Creates the authentication routes with their required dependencies
export function createAuthRouter(registrationService: Pick<RegistrationService, 'register'>): Router {

    const router = Router();

    router.post('/register', async (req, res) => {

        // Validates and normalizes the registration input
        const result = registerSchema.safeParse(req.body);

        if (!result.success) {
            res.status(400).json({code: 'INVALID_REGISTRATION_INPUT'});
            return;
        }

        try {
            await registrationService.register(result.data);
        } catch (error) {
            if (!(error instanceof RegistrationError)) {
                throw error;
            }

            if (error.code === 'INSTITUTION_NOT_FOUND') {
                res.status(400).json({code: 'INVALID_REGISTRATION_INPUT'});
                return;
            }

            if (error.code !== 'USER_ALREADY_EXISTS') {
                throw error;
            }
        }

        // Returns the same response for new and existing accounts
        // to reduce account enumeration through API responses
        res.status(202).json({code: 'REGISTRATION_REQUEST_ACCEPTED'});
    });

    return router;
}