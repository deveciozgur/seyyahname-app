// Runs once when a server instance starts. One log line per process: two different PIDs in the log mean the host
// runs several workers, each with its own in-memory copy of the limits (they share DATA_DIR/.limits.json).
export function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  console.log(JSON.stringify({ t: new Date().toISOString(), event: 'server.start', pid: process.pid, node: process.version }));
}
