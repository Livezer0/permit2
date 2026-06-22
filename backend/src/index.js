import express from 'express';
import cors from 'cors';
import 'dotenv/config';

import authRoutes from './routes/auth.js';
import ptwRoutes from './routes/ptw.js';
import clearanceRoutes from './routes/clearances.js';
import logRoutes from './routes/logs.js';
import traRoutes from './routes/tra.js';
import scanRoutes from './routes/scan.js';
import notificationRoutes from './routes/notifications.js';
import { errorHandler } from './middleware/error.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.get('/health', (_req, res) => res.json({ ok: true }));

app.use('/api/auth', authRoutes);
app.use('/api/ptw', ptwRoutes);
app.use('/api/clearances', clearanceRoutes);
app.use('/api/logs', logRoutes);
app.use('/api/tra', traRoutes);
app.use('/api/scan', scanRoutes);
app.use('/api/notifications', notificationRoutes);

app.use(errorHandler);

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`PTW API listening on :${port}`));

export default app;
