import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

vi.mock('astral-loom-widgets', () => ({
  AssetBadge: ({ assetCode }: { assetCode: string }) => <span>{assetCode}</span>,
  BalanceCard: ({ publicKey }: { publicKey: string }) => (
    <div data-testid="balance-card" data-public-key={publicKey} />
  ),
  QRPaymentRequest: ({ destination }: { destination: string }) => (
    <div data-testid="payment-request" data-destination={destination} />
  ),
  TransactionHistory: ({ publicKey }: { publicKey: string }) => (
    <div data-testid="transaction-history" data-public-key={publicKey} />
  ),
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('site widget showcase and quick start', () => {
  it('switches themes and updates the widget preview', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(document.querySelector('.site-shell[data-loom-theme="dark"]')).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }))

    expect(document.querySelector('.site-shell[data-loom-theme="light"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Switch to dark theme' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('updates live widget previews when a testnet preset is selected or edited', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Reference account' }))
    expect(screen.getByTestId('balance-card')).toHaveAttribute(
      'data-public-key',
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
    )
    expect(screen.getByTestId('payment-request')).toHaveAttribute(
      'data-destination',
      'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
    )

    await user.clear(screen.getByRole('textbox', { name: 'Testnet public key' }))
    await user.type(screen.getByRole('textbox', { name: 'Testnet public key' }), 'Gcustom')
    expect(screen.getByTestId('transaction-history')).toHaveAttribute('data-public-key', 'Gcustom')
  })

  it('supports keyboard navigation and copies the selected package quick start', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    render(<App />)

    const kitTab = screen.getByRole('tab', { name: 'astral-loom-kit' })
    kitTab.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'astral-loom-cli' })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tabpanel')).toHaveTextContent(
      'npm install astral-loom-widgets @stellar/stellar-sdk react react-dom',
    )
    await user.click(screen.getByRole('button', { name: 'Copy snippet' }))

    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining("import { BalanceCard } from 'astral-loom-widgets'"),
    )
    expect(screen.getByRole('status')).toHaveTextContent('astral-loom-widgets quick start copied.')
  })
})
