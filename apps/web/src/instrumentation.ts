export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  if (process.env.ENABLE_SCHEDULER === 'false') return;
  try {
    const mod = await import('./lib/scheduler');
    mod.startScheduler();
  } catch (err) {
    console.error('[instrumentation] scheduler not started:', err instanceof Error ? err.message : err);
  }
}
