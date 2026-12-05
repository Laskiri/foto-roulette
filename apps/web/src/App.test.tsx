import { APP_NAME } from '@foto-roulette/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('shows the app name as the page heading', () => {
    // The typed binding makes lint fail if the shared import ever stops resolving.
    const expectedHeading: string = APP_NAME;

    render(<App />);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(expectedHeading);
  });
});
