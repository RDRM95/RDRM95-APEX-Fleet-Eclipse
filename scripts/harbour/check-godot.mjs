import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { harbourServer } from './server.mjs';

// Start a fresh session only. Never drive an existing player's battle.
const server=harbourServer();
await new Promise((resolve,reject)=>server.once('error',reject).listen(5198,'127.0.0.1',resolve));
try {
  const godot = process.argv[2] || 'godot';
  const project = fileURLToPath(new URL('../../native/vancouver/',import.meta.url));
  const child=spawn(godot,['--headless','--path',project,'--script','res://check_live.gd'],
    {stdio:'inherit',timeout:55000});
  const status=await new Promise((resolve,reject)=>child.once('error',reject).once('exit',resolve));
  process.exitCode=status??1;
} finally {
  server.close();
}
