import { expect, it, vi } from 'vitest';
import health from '../../server/middleware/health.js';

it.each(['GET', 'HEAD'])('%s /health completes before static files are served', method => {
  const ctx = { method, path: '/health', set: vi.fn() };
  const next = vi.fn();
  const before = Date.now();
  health(ctx, next);
  expect(ctx.body).toMatch(/^\d+$/);
  expect(Number(ctx.body)).toBeGreaterThanOrEqual(before);
  expect(Number(ctx.body)).toBeLessThanOrEqual(Date.now());
  expect(ctx.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
  expect(next).not.toHaveBeenCalled();
});

it.each([['GET', '/'], ['GET', '/health/details'], ['POST', '/health']])(
  '%s %s continues through the application',
  async (method, path) => {
    const next = vi.fn().mockResolvedValue('downstream');
    await expect(health({ method, path }, next)).resolves.toBe('downstream');
    expect(next).toHaveBeenCalledOnce();
  }
);
