import { describe, it, expect } from 'vitest';

describe('Example test suite', () => {
  it('should pass a simple test', () => {
    expect(1).toBe(1);
  });

  it('should test string operations', () => {
    const str = 'hello world';
    expect(str.split(' ')).toEqual(['hello', 'world']);
  });
});