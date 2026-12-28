import { useEffect, useRef, useState } from 'react';

function isSafeMediaUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return false;
  return /^(https:|blob:)/i.test(raw);
}

export default function SpecialMessageCard({
  message,
  isOutgoing,
  onEditContact,
  onAddContact,
  onVotePoll,
  onEditMeet,
  onSaveMeetDetail,
  audioSpeed = 1,
  onAudioSpeedChange,
  onCancelAttachmentUpload,
  IconComponent,
}) {
  const audioRef = useRef(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioError, setAudioError] = useState('');
  const data = message.attachmentData || {};
  const type = message.attachmentType;
  const Icon = IconComponent || (({ type: iconType }) => <span aria-hidden="true">{iconType}</span>);
  const audioProgress = audioDuration ? Math.min(100, Math.max(0, audioCurrentTime / audioDuration * 100)) : 0;
  const uploadActive = data.uploadStage === 'uploading' || data.uploadStage === 'publishing';
  const uploadProgress = Math.max(0, Math.min(100, Number(data.uploadProgress || 0)));
  const uploadStatus = uploadActive ? `${data.uploadStage === 'publishing' ? 'Publishing' : 'Uploading'} ${uploadProgress}%` : '';
  const uploadPanel = uploadActive ? (
    <div className="attachmentUploadProgress" role="status" aria-label="Attachment upload progress">
      <progress max="100" value={uploadProgress} />
      <span>{uploadStatus}</span>
      {data.uploadStage === 'uploading' ? <button type="button" onClick={onCancelAttachmentUpload}>Cancel</button> : null}
    </div>
  ) : null;
  const audioClock = (seconds = 0) => {
    const mins = Math.floor(seconds / 60).toString().padStart(2, '0');
    const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  };

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = Number(audioSpeed) || 1;
  }, [audioSpeed]);

  async function toggleAudioPlayback() {
    const audio = audioRef.current;
    if (!audio) return;
    setAudioError('');
    if (audio.paused) {
      // Pause any other playing audio elements so voice notes never overlap
      if (typeof document !== 'undefined') {
        document.querySelectorAll('audio').forEach((el) => {
          if (el !== audio && !el.paused) {
            try { el.pause(); } catch {}
          }
        });
      }
      try {
        audio.playbackRate = Number(audioSpeed) || 1;
        await audio.play();
        setAudioPlaying(true);
      } catch {
        setAudioPlaying(false);
        setAudioError('Could not play audio — tap to retry');
      }
      return;
    }
    audio.pause();
    setAudioPlaying(false);
  }

  if (!type) return null;
  if (type === 'document') {
    const sourceLabel = data.durable ? 'Firebase attachment' : (data.previewExpired ? 'local preview expired' : 'local preview');
    return (
      <div className="specialMessageCard specialDocumentCard">
        <Icon type="document" />
        <div><span>Vault Document</span><strong>{data.title || 'Document'}</strong><small>{data.fileType || 'File'} · {data.size || 'Ready'} · {sourceLabel}</small></div>
        {uploadPanel}
        <div className="specialCardActions">
          {isSafeMediaUrl(data.url) ? <a href={data.url} target="_blank" rel="noopener noreferrer">Preview</a> : <button type="button" disabled>Preview unavailable</button>}
          {isSafeMediaUrl(data.url) ? <a href={data.url} download={data.title}>Download</a> : <button type="button" disabled>Download unavailable</button>}
        </div>
      </div>
    );
  }
  if (type === 'image') {
    const sourceLabel = data.durable ? 'Firebase image' : (data.previewExpired ? 'local preview expired' : 'local image preview');
    return (
      <div className="specialMessageCard specialImageCard">
        {data.url ? <img src={data.url} alt={data.title || 'Shared visual'} /> : <Icon type="gallery" />}
        <div><span>{data.mode || 'Image'}</span><strong>{data.title || 'Shared image'}</strong><small>{data.quality || 'Simple'} · {sourceLabel}</small></div>
        {uploadPanel}
        <div className="specialCardActions">
          {isSafeMediaUrl(data.url) ? <a href={data.url} target="_blank" rel="noopener noreferrer">Preview</a> : <button type="button" disabled>Preview unavailable</button>}
          {isSafeMediaUrl(data.url) ? <a href={data.url} download={data.title}>Download</a> : null}
        </div>
      </div>
    );
  }
  if (type === 'audio') {
    const peaks = Array.isArray(data.waveformPeaks) && data.waveformPeaks.length
      ? data.waveformPeaks
      : [0.32, 0.55, 0.42, 0.78, 0.64, 0.35, 0.82, 0.9, 0.48, 0.68, 0.52, 0.38, 0.74, 0.85, 0.56, 0.42, 0.66, 0.78, 0.44, 0.62, 0.36, 0.54, 0.42, 0.28];
    const effectiveDuration = Number.isFinite(audioDuration) && audioDuration > 0
      ? audioDuration
      : (Number.isFinite(Number(data.durationSeconds)) ? Number(data.durationSeconds) : 0);
    const handleSeekWaveform = (event) => {
      event.stopPropagation();
      const audio = audioRef.current;
      if (!audio || !effectiveDuration) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
      audio.currentTime = ratio * effectiveDuration;
      setAudioCurrentTime(audio.currentTime);
    };
    const handleWaveformKeyDown = (event) => {
      const audio = audioRef.current;
      if (!audio || !effectiveDuration) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        audio.currentTime = Math.min(effectiveDuration, (audio.currentTime || 0) + 2);
        setAudioCurrentTime(audio.currentTime);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        audio.currentTime = Math.max(0, (audio.currentTime || 0) - 2);
        setAudioCurrentTime(audio.currentTime);
      } else if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        toggleAudioPlayback();
      }
    };
    return (
      <div
        className="specialMessageCard specialAudioCard"
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <div className="voiceCardHeaderRow">
          <span>Voice Message</span>
          <div className="audioSpeedControls">
            {[1, 1.5, 2].map((rate) => (
              <button
                key={rate}
                type="button"
                className={Number(audioSpeed) === rate ? 'activeAudioSpeed' : ''}
                onClick={(event) => {
                  event.stopPropagation();
                  onAudioSpeedChange(rate);
                }}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>
        {data.url ? (
          <div className="audioListenPanel">
            <button
              type="button"
              className="audioPlayButton"
              onClick={toggleAudioPlayback}
              aria-label={audioPlaying ? 'Pause voice note' : 'Play voice note'}
            >
              {audioPlaying ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <polygon points="6 4 20 12 6 20 6 4" />
                </svg>
              )}
            </button>
            <div className="audioWaveContainer">
              <div
                className="audioWaveformBars"
                role="slider"
                tabIndex={0}
                aria-label="Seek voice message"
                aria-valuemin={0}
                aria-valuemax={Math.round(effectiveDuration)}
                aria-valuenow={Math.round(audioCurrentTime)}
                onClick={handleSeekWaveform}
                onKeyDown={handleWaveformKeyDown}
              >
                {peaks.map((peak, index) => {
                  const barPct = ((index + 1) / peaks.length) * 100;
                  const played = audioProgress >= barPct;
                  return (
                    <i
                      key={index}
                      className={played ? 'playedWaveBar' : ''}
                      style={{ '--bar-h': `${Math.round(Math.max(0.18, Math.min(1, Number(peak) || 0.4)) * 100)}%` }}
                    />
                  );
                })}
              </div>
              <small className="audioDurationClock">
                {audioClock(audioCurrentTime)} / {audioClock(effectiveDuration)}
              </small>
              {audioError ? <small className="audioMissingNotice" role="alert">{audioError}</small> : null}
            </div>
            <audio
              ref={audioRef}
              src={data.url}
              preload="metadata"
              onLoadedMetadata={(event) => {
                const dur = event.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) setAudioDuration(dur);
              }}
              onTimeUpdate={(event) => setAudioCurrentTime(event.currentTarget.currentTime || 0)}
              onPlay={() => { setAudioPlaying(true); setAudioError(''); }}
              onPause={() => setAudioPlaying(false)}
              onEnded={() => { setAudioPlaying(false); setAudioCurrentTime(0); }}
              onError={() => { setAudioPlaying(false); setAudioError('Audio failed to load — tap to retry'); }}
            />
          </div>
        ) : <small className="audioMissingNotice">Audio unavailable - record or upload again</small>}
        {data.signGloss ? (
          <div className="audioSignTranslationPanel">
            <span>🤟 Audio-to-Sign Gloss</span>
            <strong>{data.signGloss}</strong>
          </div>
        ) : null}
        {uploadPanel}
      </div>
    );
  }
  if (type === 'cameraClip') {
    return <div className="specialMessageCard specialCameraCard"><Icon type="camera" /><div><span>Live Camera Clip</span><strong>{data.title || 'Snap-style camera clip'}</strong><small>{data.camera || 'Front camera'} · switch camera supported</small></div><button type="button">Open</button></div>;
  }
  if (type === 'meet') {
    return (
      <div className="specialMessageCard specialMeetCard">
        <Icon type="event" />
        <div><span>Meet Moment</span><strong>{data.title || 'Signova Meet Moment'}</strong><small>{data.date} · {data.time} · Reminder {data.reminder}</small><em>{isOutgoing ? 'You can edit this meet moment after sending.' : 'Save this to notes, reminders, calendar, or alarms.'}</em></div>
        {isOutgoing ? <button type="button" onClick={onEditMeet}>Edit</button> : <div className="meetReceiverActions"><button type="button" onClick={() => onSaveMeetDetail('notes')}>Notes</button><button type="button" onClick={() => onSaveMeetDetail('reminder')}>Reminder</button><button type="button" onClick={() => onSaveMeetDetail('calendar')}>Calendar</button><button type="button" onClick={() => onSaveMeetDetail('alarm')}>Alarm</button></div>}
      </div>
    );
  }
  if (type === 'poll') {
    const options = data.options || [];
    const votes = data.votes || options.map(() => 0);
    const totalVotes = votes.reduce((total, vote) => total + Number(vote || 0), 0);
    return (
      <div className="specialMessageCard specialPollCard">
        <Icon type="poll" />
        <div><span>Audience Poll</span><strong>{data.title || 'Poll'}</strong><div className="specialPollOptions">{options.map((option, index) => <button type="button" className={data.selectedOption === index ? 'selectedPollOption' : ''} key={`${option}-${index}`} onClick={() => onVotePoll(index)}><span>{index + 1}. {option}</span><i style={{ '--poll-percent': `${totalVotes ? Math.round((votes[index] || 0) / totalVotes * 100) : 0}%` }} /><small>{votes[index] || 0} vote{(votes[index] || 0) === 1 ? '' : 's'} · {totalVotes ? Math.round((votes[index] || 0) / totalVotes * 100) : 0}%</small></button>)}</div><small>{totalVotes ? `${totalVotes} audience response${totalVotes === 1 ? '' : 's'} collected` : 'Waiting for audience responses'}</small></div>
      </div>
    );
  }
  if (type === 'contact') {
    return <div className="specialMessageCard specialContactCard"><Icon type="contact" /><div><span>Signova Contact</span><strong>{data.title || 'Contact'}</strong><small>{data.username}{data.number ? ` · ${data.number}` : ''}</small></div><button type="button" onClick={isOutgoing ? onEditContact : onAddContact}>{isOutgoing ? 'Edit' : 'Add'}</button></div>;
  }
  if (type === 'sticker') {
    return <div className="specialMessageCard specialStickerCard"><Icon type="sticker" /><div><span>Gesture Sticker</span><strong>{data.title}</strong><small>{data.note}</small></div></div>;
  }
  return null;
}
