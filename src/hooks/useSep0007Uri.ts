import { useMemo } from 'react';
import { StrKey } from '@stellar/stellar-sdk';
import { isPositiveStellarAmount } from '../utils/format';
import { sanitizeDisplayText } from '../utils/sanitize';
import { interpolate } from '../i18n/defaultMessages';
import { useLoomLocale } from '../i18n/LoomLocaleProvider';

export const MAX_MEMO_TEXT_BYTES = 28;

export type Sep0007ValidationErrorCode =
  'invalid_destination' | 'invalid_issuer' | 'invalid_amount' | 'invalid_memo';

export interface Sep0007ValidationError {
  code: Sep0007ValidationErrorCode;
  title: string;
  message: string;
}

export interface UseSep0007UriOptions {
  /** Destination Stellar Ed25519 public key (`G...`, 56 chars) */
  destination: string;
  /** Optional positive decimal amount (up to 7 decimal places, within int64 stroops) */
  amount?: string | undefined;
  /** Asset code (defaults to `'XLM'`) */
  assetCode?: string | undefined;
  /** Issuer public key (required for non-native assets) */
  assetIssuer?: string | undefined;
  /** Optional text memo (max 28 UTF-8 bytes) */
  memo?: string | undefined;
}

export interface UseSep0007UriResult {
  /** Valid `web+stellar:pay?...` URI, or `null` when validation fails */
  uri: string | null;
  /** True when all inputs satisfy SEP-0007 validation rules */
  isValid: boolean;
  /** True only when asset is native XLM with no issuer */
  isNative: boolean;
  /** Trimmed asset code (defaults to `'XLM'`) */
  normalizedAsset: string;
  /** BiDi/control-character sanitized memo safe for plain-text display */
  displayMemo: string;
  /** First validation failure, or `null` when valid */
  error: Sep0007ValidationError | null;
}

function getUtf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

/**
 * Headless hook that validates SEP-0007 payment parameters (destination StrKey,
 * non-native issuer StrKey, exact int64 stroop amount, 28-byte UTF-8 memo) and
 * constructs a `web+stellar:pay` URI.
 */
export function useSep0007Uri({
  destination,
  amount,
  assetCode = 'XLM',
  assetIssuer,
  memo,
}: UseSep0007UriOptions): UseSep0007UriResult {
  const { messages } = useLoomLocale();

  return useMemo(() => {
    const normalizedAsset = assetCode.trim() || 'XLM';
    const isNative = normalizedAsset.toUpperCase() === 'XLM' && !assetIssuer;
    const displayMemo = memo ? sanitizeDisplayText(memo) : '';

    if (!StrKey.isValidEd25519PublicKey(destination)) {
      return {
        uri: null,
        isValid: false,
        isNative,
        normalizedAsset,
        displayMemo,
        error: {
          code: 'invalid_destination',
          title: messages.invalidAddressTitle,
          message: messages.invalidAddressMessage,
        },
      };
    }

    if (!isNative && (!assetIssuer || !StrKey.isValidEd25519PublicKey(assetIssuer))) {
      return {
        uri: null,
        isValid: false,
        isNative,
        normalizedAsset,
        displayMemo,
        error: {
          code: 'invalid_issuer',
          title: messages.invalidIssuerTitle,
          message: interpolate(messages.invalidIssuerMessage, { assetCode: normalizedAsset }),
        },
      };
    }

    if (amount !== undefined && amount !== '' && !isPositiveStellarAmount(amount)) {
      return {
        uri: null,
        isValid: false,
        isNative,
        normalizedAsset,
        displayMemo,
        error: {
          code: 'invalid_amount',
          title: messages.invalidAmountTitle,
          message: messages.invalidAmountMessage,
        },
      };
    }

    if (memo && getUtf8ByteLength(memo) > MAX_MEMO_TEXT_BYTES) {
      return {
        uri: null,
        isValid: false,
        isNative,
        normalizedAsset,
        displayMemo,
        error: {
          code: 'invalid_memo',
          title: messages.invalidMemoTitle,
          message: interpolate(messages.invalidMemoMessage, { max: MAX_MEMO_TEXT_BYTES }),
        },
      };
    }

    const params = new URLSearchParams();
    params.set('destination', destination);
    if (amount) {
      params.set('amount', amount.trim());
    }
    if (!isNative && assetIssuer) {
      params.set('asset_code', normalizedAsset);
      params.set('asset_issuer', assetIssuer);
    }
    if (memo) {
      params.set('memo', memo);
      params.set('memo_type', 'MEMO_TEXT');
    }

    return {
      uri: `web+stellar:pay?${params.toString()}`,
      isValid: true,
      isNative,
      normalizedAsset,
      displayMemo,
      error: null,
    };
  }, [amount, assetCode, assetIssuer, destination, memo, messages]);
}
