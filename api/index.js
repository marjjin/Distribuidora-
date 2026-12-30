// Entrada para Vercel: demo con datos inventados en memoria. No usar con datos reales.
import { randomBytes } from 'node:crypto';

process.env.DEMO = '1';
process.env.DB_FILE = ':memory:';
const { seed } = await import('../server/seed.js');
const { app } = await import('../server/app.js');
seed(randomBytes(24).toString('hex'));

export default app;
