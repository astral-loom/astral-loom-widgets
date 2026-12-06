import { describe, it, expect } from 'vitest';
import { Networks } from '@stellar/stellar-sdk';
import { NETWORK_PRESETS, SIMULATION_SOURCE_ACCOUNT } from './network';

describe('Widgets network presets', () => {
  it('defines valid Horizon, Soroban RPC, and official passphrases for all networks', () => {
    expect(NETWORK_PRESETS.testnet).toEqual({
      horizonUrl: 'https://horizon-testnet.stellar.org',
      rpcUrl: 'https://soroban-testnet.stellar.org',
      networkPassphrase: Networks.TESTNET,
      explorerUrl: 'https://stellar.expert/explorer/testnet',
    });
    expect(NETWORK_PRESETS.mainnet).toEqual({
      horizonUrl: 'https://horizon.stellar.org',
      rpcUrl: 'https://mainnet.sorobanrpc.com',
      networkPassphrase: Networks.PUBLIC,
      explorerUrl: 'https://stellar.expert/explorer/public',
    });
    expect(NETWORK_PRESETS.futurenet).toEqual({
      horizonUrl: 'https://horizon-futurenet.stellar.org',
      rpcUrl: 'https://rpc-futurenet.stellar.org',
      networkPassphrase: Networks.FUTURENET,
      explorerUrl: 'https://stellar.expert/explorer/futurenet',
    });
    expect(SIMULATION_SOURCE_ACCOUNT).toBe(
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
    );
  });
});
