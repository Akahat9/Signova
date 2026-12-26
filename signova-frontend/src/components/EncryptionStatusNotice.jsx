import React from 'react';

export default function EncryptionStatusNotice({ capability }) {
  const active = capability?.available === true
    && Boolean(capability.protocol)
    && Number(capability.verifiedDevices) > 0;

  if (active) {
    return null;
  }

  return (
    <details className="encryptionStatusNotice encryptionStatusUnavailable">
      <summary aria-label="End-to-end encryption unavailable">
        <span className="encryptionStatusIcon" aria-hidden="true">!</span>
        <span>E2EE unavailable</span>
      </summary>
      <div className="encryptionStatusPopover" role="status">
        <strong>End-to-end encryption is not active</strong>
        <p>
          {capability?.reason || 'Messages are not currently protected by verified end-to-end encryption.'}
        </p>
        <small>Avoid sharing highly sensitive information in this preview.</small>
      </div>
    </details>
  );
}
