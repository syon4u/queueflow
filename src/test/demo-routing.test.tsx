import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AppRouter from '@/AppRouter';
import '@/i18n/i18n';

vi.unmock('react-i18next');
vi.unmock('react-router-dom');

afterEach(() => {
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
});

describe('Demo direct visits', () => {
  it.each(['/', '/queueflow-demo/'])('returns to the exact static host root %s', async base => {
    vi.stubEnv('BASE_URL', base);
    window.history.replaceState(null, '', base + 'demo/');
    render(<AppRouter />);
    expect(await screen.findByRole('link', { name: 'QueueFlow' }, { timeout: 5000 })).toHaveAttribute('href', base);
    expect(screen.getByRole('button', { name: 'Join sample queue' })).toBeEnabled();
  });
});
