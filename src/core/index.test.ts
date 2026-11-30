import { describe, expect, it } from 'vitest';
import { CORE_VERSION } from './index';

describe('scaffold', () => {
  it('exports core version', () => {
    expect(CORE_VERSION).toBe(1);
  });
});
