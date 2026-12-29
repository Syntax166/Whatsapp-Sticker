import { describe, it, expect } from 'vitest';

describe('project setup', () => {
  it('runs vitest in jsdom environment', () => {
    expect(typeof document).toBe('object');
  });
});
