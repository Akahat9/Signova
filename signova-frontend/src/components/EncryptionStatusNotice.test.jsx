import { render, screen } from '@testing-library/react';
import EncryptionStatusNotice from './EncryptionStatusNotice';

test('shows unavailable unless protocol and verified devices are present', () => {
  render(<EncryptionStatusNotice capability={{
    available: false,
    protocol: null,
    verifiedDevices: 0,
    reason: 'Local preview only.',
  }} />);

  expect(screen.getByText('E2EE unavailable')).toBeInTheDocument();
  expect(screen.getByText('End-to-end encryption is not active')).toBeInTheDocument();
});

test('hides badge when E2EE is active for a verified session', () => {
  const { container } = render(<EncryptionStatusNotice capability={{
    available: true,
    protocol: 'MLS 1.0',
    verifiedDevices: 2,
  }} />);

  expect(container).toBeEmptyDOMElement();
  expect(screen.queryByText('E2EE active')).not.toBeInTheDocument();
  expect(screen.queryByText('E2EE unavailable')).not.toBeInTheDocument();
});
