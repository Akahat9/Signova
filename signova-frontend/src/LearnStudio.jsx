import { useEffect, useMemo, useRef, useState } from 'react';
import Signova3DAvatar from './Signova3DAvatar';
import Signova2DAvatar from './Signova2DAvatar';
import { resolveSignQueue, SIGN_LANGUAGES, SIGN_TYPES } from './signLearningData';
import { TIER1_SPOKEN_LANGUAGES, translateSignText } from './features/learning/nativeLanguages';
import {
  getLearnTodayAnalytics,
  recordPracticeSeconds,
  recordQuizAttempt,
  recordSignPractised,
  useLearningAnalytics,
} from './features/progress/learningAnalyticsStore';

const SPEEDS = [
  { label: '0.5x', value: 0.55 },
  { label: '1x', value: 1 },
  { label: '1.35x', value: 1.35 },
];
const LEARN_SETTINGS_STORAGE_KEY = 'signova-learn-settings-v1';
const EMPTY_LESSON = {
  id: 'ready',
  label: 'Hello',
  type: 'Word',
  meaning: 'A common greeting used to start a conversation.',
  handshape: 'Use an open palm.',
  movement: 'Move your hand gently from side to side.',
  expression: 'Smile naturally.',
  poses: [{ left: [-0.2, 0, -0.2], right: [0.2, 0, 0.2] }],
};

function loadLearnSettings() {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(LEARN_SETTINGS_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

export default function LearnStudio({
  cameraEnabled,
  liveSign,
  learningFeedback,
  onOpenLibrary,
  onOpenProgress,
  onStartCamera,
  onStopCamera,
  onSpeak,
  videoRef,
  canvasRef,
  appProgressStats,
  dailyGoal,
}) {
  const savedSettings = useMemo(loadLearnSettings, []);
  const [language, setLanguage] = useState(() => savedSettings.language || 'ISL');
  const [spokenLanguage, setSpokenLanguage] = useState(() => savedSettings.spokenLanguage || 'English');
  const [signType, setSignType] = useState(() => savedSettings.signType || 'Word');
  const [coach, setCoach] = useState(() => savedSettings.coach || 'female');
  const [avatarStyle, setAvatarStyle] = useState(() => savedSettings.avatarStyle || '3d');
  const [mode, setMode] = useState(() => savedSettings.mode || 'text');
  const initialPrompt = savedSettings.prompt === 'Are you okay?' ? '' : (savedSettings.prompt || '');
  const [prompt, setPrompt] = useState(initialPrompt);
  const [queue, setQueue] = useState(() => (initialPrompt ? resolveSignQueue(initialPrompt) : [EMPTY_LESSON]));
  const [queueIndex, setQueueIndex] = useState(0);
  const [poseIndex, setPoseIndex] = useState(0);
  const [speed, setSpeed] = useState(() => Number(savedSettings.speed) || 1);
  const [targetFps] = useState(() => savedSettings.targetFps || 'adaptive');
  const [paused, setPaused] = useState(false);
  const [view] = useState(() => savedSettings.view || 'front');
  const [avatarTouch, setAvatarTouch] = useState({ x: 0, y: 0 });
  const avatarTouchRef = useRef(null);
  const [guideStep, setGuideStep] = useState(0);
  const [practiceMode, setPracticeMode] = useState(() => (
    savedSettings.practiceMode === 'quiz' ? 'practice' : (savedSettings.practiceMode || 'practice')
  ));
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizAnswer, setQuizAnswer] = useState('');
  const [autoVoice, setAutoVoice] = useState(() => savedSettings.autoVoice !== false);
  const analytics = useLearningAnalytics();
  const spokenDetectionRef = useRef('');
  const autoVoiceTimerRef = useRef(null);
  const onSpeakRef = useRef(onSpeak);
  onSpeakRef.current = onSpeak;

  const activeSign = queue[queueIndex] || queue[0];
  const detectedAnimation = useMemo(
    () => (liveSign?.phrase ? resolveSignQueue(liveSign.phrase)[0] : null),
    [liveSign?.phrase],
  );
  const presentedSign = mode === 'camera' && liveSign?.phrase
    ? { ...(detectedAnimation || activeSign), label: liveSign.phrase, meaning: learningFeedback }
    : activeSign;
  const poses = presentedSign?.poses || [];
  const progress = poses.length ? ((poseIndex + 1) / poses.length) * 100 : 0;
  const learnToday = getLearnTodayAnalytics(analytics, appProgressStats, dailyGoal);
  const dailyPercent = learnToday.dailyPercent;

  useEffect(() => {
    if (paused) return undefined;
    const timer = window.setInterval(() => {
      recordPracticeSeconds(5);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused]);

  useEffect(() => {
    if (mode === 'camera' && cameraEnabled && liveSign?.phrase) {
      recordSignPractised(liveSign.phrase);
    }
  }, [cameraEnabled, liveSign?.phrase, mode]);

  useEffect(() => {
    if (paused || poses.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setPoseIndex((current) => {
        if (current < poses.length - 1) return current + 1;
        setQueueIndex((item) => (item + 1) % queue.length);
        return 0;
      });
    }, Math.round(1150 / speed));
    return () => window.clearInterval(timer);
  }, [paused, poses.length, queue.length, speed]);

  useEffect(() => {
    setPoseIndex(0);
  }, [queueIndex]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LEARN_SETTINGS_STORAGE_KEY, JSON.stringify({
        language,
        spokenLanguage,
        signType,
        coach,
        avatarStyle,
        mode,
        prompt,
        speed,
        targetFps,
        view,
        practiceMode,
        autoVoice,
      }));
    } catch {
      // Learning remains usable when browser storage is unavailable.
    }
  }, [autoVoice, avatarStyle, coach, language, mode, practiceMode, prompt, signType, speed, spokenLanguage, targetFps, view]);

  useEffect(() => {
    window.clearTimeout(autoVoiceTimerRef.current);
    if (mode !== 'camera' || !cameraEnabled || !autoVoice) {
      spokenDetectionRef.current = '';
      return undefined;
    }
    if (!liveSign?.phrase) {
      spokenDetectionRef.current = '';
      return undefined;
    }
    const detectionKey = String(liveSign.label || liveSign.phrase).toLowerCase();
    if (spokenDetectionRef.current === detectionKey) return undefined;
    autoVoiceTimerRef.current = window.setTimeout(() => {
      spokenDetectionRef.current = detectionKey;
      onSpeakRef.current?.(liveSign.phrase, language);
    }, 180);
    return () => window.clearTimeout(autoVoiceTimerRef.current);
  }, [autoVoice, cameraEnabled, language, liveSign?.label, liveSign?.phrase, mode]);

  const guide = useMemo(() => [
    ['Handshape', activeSign?.handshape || 'Use an open palm.'],
    ['Movement', activeSign?.movement || 'Move your hand gently from side to side.'],
    ['Expression', activeSign?.expression || 'Smile naturally.'],
  ], [activeSign]);

  function presentText() {
    if (!prompt.trim()) return;
    const nextQueue = resolveSignQueue(prompt);
    setQueue(nextQueue);
    setQueueIndex(0);
    setPoseIndex(0);
    setPaused(false);
    setQuizAnswer('');
    recordSignPractised(prompt.trim());
    setSignType(nextQueue.length > 1 ? 'Sentence' : nextQueue[0]?.type || 'Word');
  }

  function replay() {
    setQueueIndex(0);
    setPoseIndex(0);
    setPaused(false);
  }

  function activateCameraMode() {
    setMode('camera');
    spokenDetectionRef.current = '';
    onSpeakRef.current?.('Live sign voice ready', language);
  }

  function startAvatarTouch(event) {
    avatarTouchRef.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, origin: avatarTouch };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function moveAvatarTouch(event) {
    const drag = avatarTouchRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    setAvatarTouch({
      x: Math.max(-1, Math.min(1, drag.origin.x + ((event.clientX - drag.x) / 180))),
      y: Math.max(-0.35, Math.min(0.35, drag.origin.y + ((event.clientY - drag.y) / 260))),
    });
  }

  function stopAvatarTouch(event) {
    if (avatarTouchRef.current?.pointerId === event.pointerId) avatarTouchRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }

  return (
    <section className="snvLearnPage snvLearnMinimalShell" aria-label="Signova Learn">
      <div className="snvLearnScroll">
        <header className="snvLearnHeader">
          <div className="snvLearnBrand">
            <span className="snvLearnBrandIcon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 6.5A2.5 2.5 0 0 1 4.5 4H11v16H4.5A2.5 2.5 0 0 0 2 22V6.5Z" />
                <path d="M22 6.5A2.5 2.5 0 0 0 19.5 4H13v16h6.5a2.5 2.5 0 0 1 2.5 2V6.5Z" />
              </svg>
            </span>
            <div>
              <span>SIGNOVA LEARN</span>
              <strong>Learn signs</strong>
            </div>
          </div>

          <div className="snvLearnSelectors">
            <label className="snvLearnSelectPill">
              <span className="snvSelectIcon" aria-hidden="true">🌐</span>
              <span>
                <small>Sign</small>
                <select value={language} onChange={(event) => setLanguage(event.target.value)} aria-label="Sign language">
                  {SIGN_LANGUAGES.map((item) => <option key={item}>{item}</option>)}
                </select>
              </span>
            </label>

            <label className="snvLearnSelectPill">
              <span className="snvSelectIcon" aria-hidden="true">🗣️</span>
              <span>
                <small>Voice</small>
                <select value={spokenLanguage} onChange={(event) => setSpokenLanguage(event.target.value)} aria-label="Caption and voice language">
                  {TIER1_SPOKEN_LANGUAGES.map((item) => (
                    <option value={item.id} key={item.id}>{item.nativeLabel}</option>
                  ))}
                </select>
              </span>
            </label>

            <label className="snvLearnSelectPill">
              <span className="snvSelectIcon" aria-hidden="true">🏷️</span>
              <span>
                <small>Sign type</small>
                <select value={signType} onChange={(event) => setSignType(event.target.value)} aria-label="Sign type">
                  {SIGN_TYPES.map((item) => <option key={item}>{item}</option>)}
                </select>
              </span>
            </label>

            <label className="snvLearnSelectPill">
              <span className="snvSelectIcon" aria-hidden="true">👤</span>
              <span>
                <small>Coach</small>
                <select
                  value={coach}
                  onChange={(event) => {
                    setCoach(event.target.value);
                    if (event.target.value === 'asl-starter') setLanguage('ASL');
                  }}
                  aria-label="Choose signing coach"
                >
                  <option value="female">Female coach</option>
                  <option value="male">3D coach</option>
                  <option value="asl-starter">ASL starter</option>
                </select>
              </span>
            </label>

            <label className="snvLearnSelectPill">
              <span className="snvSelectIcon" aria-hidden="true">🧊</span>
              <span>
                <small>Avatar</small>
                <select value={avatarStyle} onChange={(event) => setAvatarStyle(event.target.value)} aria-label="Choose avatar style">
                  <option value="3d">Rotatable 3D</option>
                  <option value="2d">Clear 2D</option>
                </select>
              </span>
            </label>
          </div>

          <div className="snvLearnHeaderActions">
            <button type="button" className="snvHeaderBtnOutline" onClick={onOpenLibrary} aria-label="Open library">
              <span aria-hidden="true">📖</span> Library
            </button>
            <button type="button" className="snvHeaderBtnPrimary" onClick={onOpenProgress} aria-label="Open progress">
              <span aria-hidden="true">📊</span> Progress
            </button>
          </div>
        </header>

        <section className="snvCoachGrid">
          <article className="snvAvatarCard">
            <div className="snvCardHeader">
              <div className="snvCoachBadge">
                <span aria-hidden="true">🧊</span>
                <span>{avatarStyle === '2d' ? '2D COACH' : '3D COACH'}</span>
              </div>
              <span className="snvReadyPill">
                <i aria-hidden="true" />
                {mode === 'camera' && cameraEnabled ? 'Live practice' : 'Ready to practise'}
              </span>
            </div>

            <div
              className="snvAvatarStage snvTouchAvatarStage"
              onPointerDown={startAvatarTouch}
              onPointerMove={moveAvatarTouch}
              onPointerUp={stopAvatarTouch}
              onPointerCancel={stopAvatarTouch}
              onDoubleClick={() => setAvatarTouch({ x: 0, y: 0 })}
              title="Drag coach to rotate · double-tap to reset"
            >
              {avatarStyle === '2d' ? (
                <Signova2DAvatar
                  animation={presentedSign}
                  poseIndex={poseIndex}
                  paused={paused}
                  speed={speed}
                  view={view}
                  coach={coach}
                  interaction={avatarTouch}
                  label={`${language} 2D avatar demonstrating ${presentedSign?.label}`}
                />
              ) : (
                <Signova3DAvatar
                  animation={presentedSign}
                  poseIndex={poseIndex}
                  paused={paused}
                  speed={speed}
                  view={avatarTouch.x < -0.45 || avatarTouch.x > 0.45 ? 'side' : view}
                  targetFps={targetFps}
                  coach={coach}
                  label={`${language} 3D avatar demonstrating ${presentedSign?.label}`}
                />
              )}

              <div className="snvAvatarCaption">
                <div>
                  <strong>{presentedSign?.label || 'Hello'}</strong>
                  <small>{mode === 'camera' ? (learningFeedback || 'Show your sign to the camera') : (presentedSign?.meaning || 'A friendly greeting')}</small>
                </div>
                <button
                  type="button"
                  className="snvStageResetBtn"
                  onClick={() => setAvatarTouch({ x: 0, y: 0 })}
                  aria-label="Reset coach view"
                  title="Reset coach view"
                >
                  ⛶
                </button>
              </div>
            </div>

            <div className="snvPlayback">
              <button
                type="button"
                className="snvPlayBtnPrimary"
                onClick={() => setPaused((value) => !value)}
                aria-label={paused ? 'Play' : 'Pause'}
              >
                {paused ? '▶' : '⏸'}
              </button>
              <button type="button" className="snvPlayBtnIcon" onClick={replay} aria-label="Replay">↻</button>
              <div className="snvPlaybackTrack" aria-label="Animation progress">
                <i style={{ width: `${Math.max(12, progress)}%` }} />
              </div>
              <select
                className="snvSpeedSelect"
                value={speed}
                onChange={(event) => setSpeed(Number(event.target.value))}
                aria-label="Playback speed"
              >
                {SPEEDS.map((item) => <option value={item.value} key={item.label}>{item.label}</option>)}
              </select>
              <button type="button" className="snvPlayBtnIcon" onClick={replay} aria-label="Restart loop">⟳</button>
            </div>
          </article>

          <section className="snvInteractionCard">
            <div className="snvModeTabs" role="tablist">
              <button type="button" className={mode === 'text' ? 'active' : ''} onClick={() => setMode('text')}>
                Text to Sign
              </button>
              <button type="button" className={mode === 'camera' ? 'active' : ''} onClick={activateCameraMode}>
                Sign to Text
              </button>
            </div>

            {mode === 'text' ? (
              <>
                <div className="snvPromptRow">
                  <input
                    id="snvLearnPrompt"
                    value={prompt}
                    placeholder="Type a word or sentence..."
                    onChange={(event) => setPrompt(event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') presentText(); }}
                    aria-label="Type a word or sentence"
                  />
                  <button type="button" className="snvShowSignBtn" onClick={presentText}>
                    Show sign
                  </button>
                </div>

                <div className="snvWordSpotlight">
                  <span className="snvSpotlightIcon" aria-hidden="true">👋</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>
                      {activeSign?.label || 'Hello'}
                      {spokenLanguage !== 'English' && (
                        <span style={{ marginLeft: '8px', fontSize: '0.82rem', fontWeight: 700, color: '#2563eb' }}>
                          · {translateSignText(activeSign?.label || 'Hello', spokenLanguage)}
                        </span>
                      )}
                    </strong>
                    <p>{activeSign?.meaning || 'A common greeting used to start a conversation.'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSpeakRef.current?.(translateSignText(activeSign?.label || 'Hello', spokenLanguage), spokenLanguage)}
                    aria-label="Speak sign translation"
                    title={`Listen in ${spokenLanguage}`}
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '50%',
                      border: '1px solid rgba(37,99,235,0.2)',
                      background: '#ffffff',
                      color: '#2563eb',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    🔊
                  </button>
                </div>
              </>
            ) : (
              <div className="snvCameraWorkspace">
                <div className="snvCameraPreview">
                  {cameraEnabled ? (
                    <>
                      <video autoPlay playsInline muted ref={videoRef} />
                      <canvas ref={canvasRef} aria-label="Sign tracking overlay" />
                    </>
                  ) : (
                    <button type="button" onClick={onStartCamera}>
                      <span>Camera off</span>
                      <small>Start private on-device sign practice</small>
                    </button>
                  )}
                </div>
                <div className="snvDetectionResult">
                  <span>Detected sign</span>
                  <strong>{liveSign?.phrase || 'Waiting for a sign'}</strong>
                  <div><i style={{ width: `${Math.round(Number(liveSign?.confidence || 0) * 100)}%` }} /></div>
                  <small>{Math.round(Number(liveSign?.confidence || 0) * 100)}% confidence · {learningFeedback}</small>
                  <div className="snvDetectionActions">
                    <button type="button" disabled={!liveSign?.phrase} onClick={() => onSpeak(liveSign?.phrase, language)}>Speak aloud</button>
                    <button type="button" className={autoVoice ? 'active' : ''} onClick={() => setAutoVoice((enabled) => !enabled)} aria-pressed={autoVoice}>
                      Auto voice {autoVoice ? 'on' : 'off'}
                    </button>
                    {cameraEnabled && <button type="button" onClick={onStopCamera}>Stop camera</button>}
                  </div>
                </div>
              </div>
            )}

            <div className="snvMovementGuide">
              {guide.map(([title, detail], index) => {
                const icon = index === 0 ? '🖐️' : index === 1 ? '⇄' : '😊';
                const isActive = guideStep === index;
                return (
                  <button
                    type="button"
                    className={`snvCueCard ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      setGuideStep(index);
                      setPoseIndex(Math.min(index, Math.max(0, poses.length - 1)));
                      setPaused(true);
                    }}
                    key={title}
                  >
                    <div className="snvCueTop">
                      <span className="snvCueIcon" aria-hidden="true">{icon}</span>
                      <strong>{title}</strong>
                      {isActive && <span className="snvCueCheck" aria-hidden="true">✓</span>}
                    </div>
                    <small>{detail}</small>
                  </button>
                );
              })}
            </div>

            {quizOpen && (
              <div className="snvInlineQuizBox">
                <div className="snvInlineQuizHead">
                  <strong>Quick check: What does “{activeSign?.label || 'Hello'}” mean?</strong>
                  <button type="button" onClick={() => setQuizOpen(false)} aria-label="Close quiz">✕</button>
                </div>
                <div className="snvInlineQuizOptions">
                  {['Ask for help', activeSign?.meaning, 'Say goodbye'].map((answer) => (
                    <button
                      type="button"
                      className={quizAnswer === answer ? 'selected' : ''}
                      onClick={() => {
                        setQuizAnswer(answer);
                        recordQuizAttempt(answer === activeSign?.meaning);
                      }}
                      key={answer}
                    >
                      {answer}
                    </button>
                  ))}
                </div>
                <small className="snvInlineQuizHint">
                  {quizAnswer
                    ? (quizAnswer === activeSign?.meaning ? 'Correct — progress saved locally.' : 'Try again and watch the movement cue.')
                    : 'Choose one answer.'}
                </small>
              </div>
            )}
          </section>
        </section>

        <section className="snvBottomRow">
          <article className="snvPracticeCard">
            <div className="snvBottomCardHead">
              <span aria-hidden="true">🎓</span>
              <strong>Practice</strong>
            </div>
            <div className="snvPracticeModes">
              {[
                ['practice', '🪞', 'Mirror practice', "Follow the coach's movements."],
                ['slow', '▶', 'Slow motion', 'Learn at your own pace.'],
                ['quiz', '?', 'Quick quiz', "Test what you've learned."],
              ].map(([id, icon, title, detail]) => (
                <button
                  type="button"
                  className={`snvPracticeOption ${practiceMode === id ? 'active' : ''}`}
                  onClick={() => {
                    setPracticeMode(id);
                    if (id === 'slow') {
                      setSpeed(0.55);
                      setQuizOpen(false);
                    } else if (id === 'quiz') {
                      setQuizOpen((open) => !open);
                    } else if (id === 'practice') {
                      setSpeed(1);
                      setQuizOpen(false);
                      activateCameraMode();
                    }
                  }}
                  key={id}
                >
                  <span className={`snvPracticeIcon snvPracticeIcon-${id}`} aria-hidden="true">{icon}</span>
                  <span className="snvPracticeText">
                    <strong>{title}</strong>
                    <small>{detail}</small>
                  </span>
                  <span className="snvPracticeArrow" aria-hidden="true">›</span>
                </button>
              ))}
            </div>
          </article>

          <article className="snvTodayProgressCard" onClick={onOpenProgress} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onOpenProgress?.(); }}>
            <div className="snvBottomCardHead">
              <span aria-hidden="true">📊</span>
              <strong>Today&apos;s progress</strong>
            </div>
            <div className="snvTodayBarRow">
              <div className="snvTodayTrack">
                <i style={{ width: `${dailyPercent}%` }} />
              </div>
              <span>{dailyPercent}%</span>
            </div>
            <div className="snvTodayStats">
              <div>
                <span aria-hidden="true">🕒</span>
                <strong>{learnToday.minutesPracticed} min</strong>
                <small>practiced</small>
              </div>
              <i className="snvTodayDivider" aria-hidden="true" />
              <div>
                <span aria-hidden="true">📖</span>
                <strong>{learnToday.totalSignsLearned} {learnToday.totalSignsLearned === 1 ? 'sign' : 'signs'}</strong>
                <small>learned</small>
              </div>
            </div>
          </article>
        </section>
      </div>
    </section>
  );
}
