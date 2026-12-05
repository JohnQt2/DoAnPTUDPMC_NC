import { Router } from 'express';
import { authenticate } from '../../shared/middleware/auth.middleware';
import { studyController } from './study.controller';

const router = Router();

router.use(authenticate);

router.get('/today', (req, res, next) => studyController.getToday(req, res, next));
router.post('/session/advance', (req, res, next) => studyController.advanceSession(req, res, next));
router.post('/activity-ping', (req, res, next) => studyController.activityPing(req, res, next));
router.get('/calendar', (req, res, next) => studyController.getCalendar(req, res, next));
router.patch('/goal', (req, res, next) => studyController.updateGoal(req, res, next));

export const studyRoutes = router;
