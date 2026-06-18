import { Router } from 'express';
import { signup, login, passwordReset } from '../controllers/auth.controller';

const router = Router();

router.post('/signup', signup);
router.post('/login', login);
router.post('/password-reset', passwordReset);

export default router;
