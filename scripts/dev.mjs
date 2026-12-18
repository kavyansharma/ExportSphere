import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function run(label, args, color) {
  const child = spawn(npmCmd, args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: isWin,
  });

  const prefix = `\x1b[${color}m[${label}]\x1b[0m `;
  child.stdout.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (const line of lines) {
      if (line.trim()) process.stdout.write(`${prefix}${line}\n`);
    }
  });
  child.stderr.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (const line of lines) {
      if (line.trim()) process.stderr.write(`${prefix}${line}\n`);
    }
  });
  child.on('exit', (code) => {
    if (code && code !== 0) {
      console.error(`${prefix}exited with code ${code}`);
    }
  });
  return child;
}

const server = run('server', ['run', 'dev', '--prefix', 'server'], '34');
const client = run('client', ['run', 'dev', '--prefix', 'client'], '36');

function shutdown() {
  server.kill('SIGTERM');
  client.kill('SIGTERM');
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
