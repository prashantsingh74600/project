import './env.js';
import { createServer } from 'node:http';
import { openDb } from './db.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 3000;
const db = openDb();
if (!db.prepare('SELECT COUNT(*) n FROM users').get().n) console.log('Database is empty. Run `npm run seed` to load demo data.');

const server = createServer(createApp(db));
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Set another with PORT=3001 (or stop the other server).` : e.message);
  process.exit(1);
});
server.listen(PORT, () => console.log(`HMS running on http://localhost:${PORT}`));

const stop = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
