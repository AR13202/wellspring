import { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware';
import {
  getPrograms,
  getProgramById,
  createProgram,
  updateProgram,
  deleteProgram
} from '../controllers/program.controller';

const router = Router();

router.use(authenticate);

router.get('/', getPrograms);
router.get('/:id', getProgramById);
router.post('/', createProgram);
router.put('/:id', updateProgram);
router.delete('/:id', deleteProgram);

export default router;
