// Loads <project>/.env (if present) before anything reads process.env. Node >= 22.9 built-in.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
try { process.loadEnvFile(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.env')); } catch { /* no .env: use defaults */ }
