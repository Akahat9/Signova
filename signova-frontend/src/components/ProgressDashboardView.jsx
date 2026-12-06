import React from 'react';
import { RailIcon } from './SignovaIcons';
import { formatPracticeTime, radarPolygonPoints } from '../features/progress/progressPresentation';
import {
  getLearnTodayAnalytics,
  getLibraryAnalytics,
  useLearningAnalytics,
} from '../features/progress/learningAnalyticsStore';

function safeChartCoord(value, fallback = 190) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

export default function ProgressDashboardView({
  activePanel,
  selectedProgressMetric,
  setSelectedProgressMetric,
  appProgressStats,
  formatConfidence,
  driveItems = [],
  progressRadarPoints = '100,100 100,100 100,100 100,100 100,100 100,100',
  progressSkillMetrics = [],
  showAllAchievements,
  setShowAllAchievements,
  progressAchievements = [],
  setStatus,
  openPanel,
  libraryBooks = [],
}) {
  const analytics = useLearningAnalytics();

  if (activePanel && activePanel !== 'drive') {
    return null;
  }

  const stats = appProgressStats || {
    avgConfidence: 0,
    completedActions: 0,
    createdSigns: 0,
    dailyGoal: 5,
    detectedSigns: 0,
    goalProgress: 0,
    libraryProgress: 0,
    practiceMinutes: 0,
    savedItems: 0,
    storedFiles: 0,
    uniqueDetected: 0,
  };

  const learnToday = getLearnTodayAnalytics(analytics, stats, stats.dailyGoal);
  const libAnalytics = getLibraryAnalytics(libraryBooks, analytics);

  const combinedActions = stats.completedActions + learnToday.totalSignsLearned;
  const dailyGoal = Math.max(1, Number(stats.dailyGoal) || 5);
  const overallGoalPercent = Math.min(100, Math.max(stats.goalProgress || 0, Math.round((combinedActions / dailyGoal) * 100)));
  const totalPracticeMinutes = Math.max(stats.practiceMinutes || 0, learnToday.minutesPracticed || 0);
  const streakLabel = learnToday.streakDays > 0
    ? `${learnToday.streakDays} ${learnToday.streakDays === 1 ? 'Day' : 'Days'}`
    : (combinedActions > 0 ? '1 Day' : '0 Days');

  const activitySeries = [
    ['Detect', Math.min(130, (stats.detectedSigns || 0) * 14)],
    ['Learn', Math.min(130, (learnToday.totalSignsLearned || 0) * 20)],
    ['Library', Math.min(130, Math.round((libAnalytics.overallPercent || 0) * 1.25))],
    ['Saved', Math.min(130, (stats.savedItems || 0) * 18)],
    ['Files', Math.min(130, (stats.storedFiles || 0) * 24)],
    ['Signs', Math.min(130, (stats.createdSigns || 0) * 24)],
    ['Total', Math.min(130, combinedActions * 12)],
  ];
  const xCoords = [45, 115, 185, 255, 325, 395, 465];
  const points = activitySeries.map(([label, height], index) => {
    const y = safeChartCoord(190 - Math.max(0, height), 190);
    return { x: xCoords[index], y, label };
  });
  const linePath = points.map((pt, index) => `${index === 0 ? 'M' : 'L'}${pt.x} ${pt.y}`).join(' ');
  const areaPath = `${linePath} L465 204 L45 204 Z`;

  return (
    <section className="progressDashboard progressMinimalShell" aria-label="Signova progress dashboard">
      <header className="progressTopBar">
        <div className="progressBrand">
          <span className="progressBrandIcon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="20" x2="18" y2="10" />
              <line x1="12" y1="20" x2="12" y2="4" />
              <line x1="6" y1="20" x2="6" y2="14" />
            </svg>
          </span>
          <div>
            <span>SIGNOVA PROGRESS</span>
            <strong>Learning Analytics</strong>
          </div>
        </div>

        <div className="progressHeaderRight">
          <span className="progressLivePill">
            <i aria-hidden="true" />
            Real-time tracking
          </span>
          {openPanel && (
            <>
              <button type="button" className="progressHeaderBtnOutline" onClick={() => openPanel('library')}>
                Library ({libAnalytics.overallPercent}%)
              </button>
              <button type="button" className="progressHeaderBtnPrimary" onClick={() => openPanel('learn')}>
                Open Learn
              </button>
            </>
          )}
        </div>
      </header>

      <div className="progressHeroGrid">
        <section
          className={`overallProgressCard ${selectedProgressMetric === 'Overall Progress' ? 'activeProgressMetric' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => setSelectedProgressMetric('Overall Progress')}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setSelectedProgressMetric('Overall Progress'); }}
        >
          <div className="bigProgressRing" style={{ '--progress-angle': `${overallGoalPercent * 3.6}deg` }}>
            <strong>{overallGoalPercent}%</strong>
            <span>Completed</span>
          </div>
          <div>
            <span>Overall Progress</span>
            <strong>{combinedActions ? 'Real-time progress is active.' : 'No practice data yet.'}</strong>
            <small>
              {combinedActions
                ? `${learnToday.totalSignsLearned} signs today · ${libAnalytics.booksCompletedCount}/${libAnalytics.totalBooksCount} books read.`
                : 'Practise in Learn, read in Library, or detect signs to build live analytics.'}
            </small>
          </div>
        </section>

        {[
          ['practice', 'Practice Time', formatPracticeTime(totalPracticeMinutes), `${stats.detectedSigns} detections`, 'blue'],
          ['select', 'Signs & Actions', String(combinedActions), `${learnToday.totalSignsLearned} learned today`, 'green'],
          ['progress', 'Current Streak', streakLabel, `${driveItems.length} uploads saved`, 'orange'],
          ['info', 'Avg Confidence', formatConfidence ? formatConfidence(stats.avgConfidence) : '0%', learnToday.quizAccuracy !== null ? `${learnToday.quizAccuracy}% quiz accuracy` : `${stats.uniqueDetected} unique signs`, 'yellow'],
        ].map(([icon, label, value, delta, tone]) => (
          <section
            className={`progressStatCard ${tone} ${selectedProgressMetric === label ? 'activeProgressMetric' : ''}`}
            key={label}
            role="button"
            tabIndex={0}
            onClick={() => setSelectedProgressMetric(label)}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setSelectedProgressMetric(label); }}
          >
            <span className="progressStatIcon3d"><RailIcon type={icon} /></span>
            <small>{label}</small>
            <strong>{value}</strong>
            <em>{delta}</em>
          </section>
        ))}
      </div>

      <div className="progressAnalyticsGrid">
        <section className="skillsOverviewCard">
          <div className="progressSectionHeader">
            <strong>Skills Overview</strong>
            <small>{selectedProgressMetric} · Live detections, saved signs, uploads, and community contributions.</small>
          </div>
          <div className="skillsContent">
            <div className="radarChart" aria-label="Skills radar chart">
              <svg viewBox="0 0 200 200" role="img" aria-label="Live skills spider chart">
                {[25, 50, 75, 100].map((value) => (
                  <polygon key={value} points={radarPolygonPoints([value, value, value, value, value, value])} className="radarGridPolygon" />
                ))}
                {[0, 1, 2, 3, 4, 5].map((index) => {
                  const point = radarPolygonPoints([100, 100, 100, 100, 100, 100]).split(' ')[index].split(',');
                  return <line key={index} x1="100" y1="100" x2={point[0]} y2={point[1]} className="radarAxis" />;
                })}
                <polygon points={progressRadarPoints} className="radarDataPolygon" />
                {progressRadarPoints.split(' ').map((point, index) => {
                  const [x, y] = point.split(',');
                  if (!x || !y) return null;
                  return <circle key={progressSkillMetrics[index]?.[0] || index} cx={x} cy={y} r="4" className="radarDataPoint" />;
                })}
              </svg>
              {progressSkillMetrics.map(([label], index) => (
                <em className={`radarLabel radarLabel${index + 1}`} key={label}>{label}</em>
              ))}
            </div>
            <div className="skillBars">
              {progressSkillMetrics.map(([label, value, tone]) => (
                <div
                  className={`skillBar ${tone} ${selectedProgressMetric === label ? 'activeSkillBar' : ''}`}
                  key={label}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedProgressMetric(label)}
                  onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setSelectedProgressMetric(label); }}
                >
                  <span><b>{label}</b><em>{value}%</em></span>
                  <i><strong style={{ width: `${value}%` }} /></i>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="weeklyActivityCard">
          <div className="progressSectionHeader">
            <strong>Live Activity & Library Breakdown</strong>
            <small>Real-time session telemetry & book reading completion.</small>
          </div>
          <div className="lineChart" aria-label="Live activity line chart">
            <svg viewBox="0 0 520 230" role="img" aria-label="Live learning activity">
              <defs>
                <linearGradient id="activityFill" x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="#2563eb" stopOpacity="0.22" />
                  <stop offset="1" stopColor="#2563eb" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[40, 80, 120, 160].map((y) => <line key={y} x1="34" x2="500" y1={y} y2={y} className="chartGrid" />)}
              <path d={areaPath} fill="url(#activityFill)" />
              <path d={linePath} className="chartLine" />
              {points.map(({ x, y, label }) => (
                <g key={label}>
                  <circle cx={x} cy={y} r="5.5" className="chartPoint" />
                  <text x={x} y="222" textAnchor="middle">{label}</text>
                </g>
              ))}
            </svg>
          </div>
          {libraryBooks.length > 0 && (
            <div className="progressBookRows">
              {libraryBooks.map((book) => {
                const entry = analytics?.bookProgress?.[book.id];
                const total = Math.max(1, book.pages?.length || 1);
                const pct = entry ? Math.min(100, Math.round(((Math.min(total, Number(entry.maxPageReached || 0) + 1)) / total) * 100)) : 0;
                return (
                  <div className="progressBookMiniRow" key={book.id}>
                    <span>{book.coverTitle}</span>
                    <div><i style={{ width: `${pct}%` }} /></div>
                    <em>{pct}%</em>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="progressBottomGrid">
        <section className="achievementCard">
          <div className="progressSectionHeader inlineHeader">
            <div>
              <strong>Achievements</strong>
              <small>{combinedActions} live actions · {driveItems.length} practice clips saved</small>
            </div>
            <button type="button" onClick={() => setShowAllAchievements((show) => !show)}>{showAllAchievements ? 'Show Less' : 'View All'}</button>
          </div>
          <div className="achievementGrid">
            {progressAchievements.slice(0, showAllAchievements ? progressAchievements.length : 4).map(([icon, label, tone]) => (
              <button
                type="button"
                className={`achievementBadge ${tone}`}
                key={label}
                onClick={() => setStatus?.(`${label} achievement ${tone === 'locked' ? 'is still locked.' : 'is complete.'}`)}
              >
                <span>{icon}</span>
                <strong>{label}</strong>
              </button>
            ))}
          </div>
        </section>

        <section className="milestoneCard">
          <div>
            <span>Next Milestone</span>
            <strong>Complete today’s goal</strong>
            <small>{Math.max(0, dailyGoal - combinedActions)} actions left.</small>
          </div>
          <div className="milestoneProgress">
            <span><b>{combinedActions} / {dailyGoal}</b><em>{overallGoalPercent}%</em></span>
            <i><strong style={{ width: `${overallGoalPercent}%` }} /></i>
          </div>
          {openPanel ? (
            <button type="button" className="progressMilestoneCta" onClick={() => openPanel('learn')}>
              Continue Practice →
            </button>
          ) : (
            <div className="trophyArt" aria-hidden="true">🏆</div>
          )}
        </section>
      </div>
    </section>
  );
}
