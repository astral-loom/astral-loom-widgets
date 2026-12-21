import { describe, expect, it } from 'vitest';
import {
  formatAddressForScreenReader,
  formatBalanceForScreenReader,
} from '../a11y-format';

describe('a11y-format', () => {
  describe('formatAddressForScreenReader', () => {
    it('formats a full Stellar public key into a concise hint', () => {
      const key = 'GABCDEFG123456789012345678901234567890123456789012WXYZ';
      expect(formatAddressForScreenReader(key)).toBe(
        'Stellar account starting with GABC and ending with WXYZ',
      );
    });

    it('handles short or empty addresses gracefully', () => {
      expect(formatAddressForScreenReader('')).toBe('Empty Stellar account');
      expect(formatAddressForScreenReader('GABC')).toBe('Stellar account GABC');
    });
  });

  describe('formatBalanceForScreenReader', () => {
    it('trims trailing zeros on native and issued assets', () => {
      expect(formatBalanceForScreenReader('10.0000000', 'XLM')).toBe('10 XLM');
      expect(formatBalanceForScreenReader('25.5000000', 'USDC')).toBe('25.5 USDC');
      expect(formatBalanceForScreenReader('0.0001000', 'EURC')).toBe('0.0001 EURC');
      expect(formatBalanceForScreenReader(42, 'XLM')).toBe('42 XLM');
    });

    it('formats incoming and outgoing directions', () => {
      expect(formatBalanceForScreenReader('+10.0000000', 'XLM', 'incoming')).toBe(
        'Received 10 XLM',
      );
      expect(formatBalanceForScreenReader('5.2500000', 'USDC', 'outgoing')).toBe(
        'Sent 5.25 USDC',
      );
    });
  });
});
