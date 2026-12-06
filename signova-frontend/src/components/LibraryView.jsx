import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  getLibraryAnalytics,
  recordBookPageView,
  recordPracticeSeconds,
  useLearningAnalytics,
} from '../features/progress/learningAnalyticsStore';
import { rankAndFilterItems, useDebouncedValue } from '../features/search/smartSearch';

const BOOK_CATEGORIES = [
  { id: 'all', label: 'All Books' },
  { id: 'letters', label: 'Alphabet' },
  { id: 'words', label: 'Words' },
  { id: 'sentences', label: 'Sentences' },
  { id: 'community', label: 'Community' },
];

export default function LibraryView({
  activePanel,
  openLibraryBook,
  signSearch,
  setSignSearch,
  filteredSigns,
  setActivePanel,
  libraryBooks,
  openLearningBook,
  libraryOpeningBookId,
  openLibraryBookId,
  currentLibraryBookPage,
  closeLearningBook,
  libraryBookView,
  setLibraryBookView,
  libraryPageFlip,
  libraryReaderRef,
  speak,
  turnLibraryPage,
  nextLibraryBookPage,
  libraryReaderPage,
}) {
  const [selectedBookFilter, setSelectedBookFilter] = useState('all');
  const searchInputRef = useRef(null);
  const analytics = useLearningAnalytics();
  const debouncedSearch = useDebouncedValue(signSearch, 150);

  useEffect(() => {
    if (!openLibraryBookId) return;
    const openedBook = (libraryBooks || []).find((b) => b.id === openLibraryBookId);
    if (!openedBook) return;
    const total = Math.max(1, openedBook.pages?.length || 1);
    const pageIdx = Math.min(total - 1, Math.max(0, Number(libraryReaderPage || 0)));
    const signLabel = openedBook.pages?.[pageIdx]?.sign || '';
    recordBookPageView(openLibraryBookId, pageIdx, total, signLabel);
  }, [libraryBooks, libraryReaderPage, openLibraryBookId]);

  useEffect(() => {
    if (activePanel !== 'library' || !openLibraryBookId) return undefined;
    const timer = window.setInterval(() => {
      recordPracticeSeconds(5);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activePanel, openLibraryBookId]);

  useEffect(() => {
    if (activePanel !== 'library') return undefined;
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePanel]);

  if (activePanel !== 'library') return null;

  const query = String(debouncedSearch || '').trim().toLowerCase();
  const categoryBooks = (libraryBooks || []).filter((book) => (
    selectedBookFilter === 'all' || book.id === selectedBookFilter
  ));
  const visibleBooks = rankAndFilterItems(
    categoryBooks,
    query,
    (book) => [
      book.coverTitle,
      book.subtitle,
      book.eyebrow,
      ...(book.pages || []).map((p) => p.sign),
    ],
  );

  const bookCoverMeta = (book) => {
    if (book.id === 'letters') return { badge: 'A-Z', tag: 'Alphabet', themeClass: 'bookThemePurple', hand: '✊' };
    if (book.id === 'words') return { badge: '1-100', tag: 'Words', themeClass: 'bookThemeBlue', hand: '✌️' };
    return { badge: '💬', tag: 'Sentences', themeClass: 'bookThemeTeal', hand: '🤟' };
  };

  const libAnalytics = getLibraryAnalytics(libraryBooks, analytics);
  const activeBookForContinue = libAnalytics.activeBook || libraryBooks?.[0];
  const currentLessonNumber = libAnalytics.hasStarted ? libAnalytics.currentLessonNumber : 1;
  const continuePercent = libAnalytics.continuePercent;
  const booksReadCount = libAnalytics.booksCompletedCount;
  const overallProgressPercent = libAnalytics.overallPercent;
  const continueMeta = activeBookForContinue ? bookCoverMeta(activeBookForContinue) : { badge: 'A-Z', themeClass: 'bookThemePurple', hand: '✊' };

  return (
    <>
      <section className={`libraryDashboard libraryMinimalShell ${openLibraryBook ? 'libraryDashboardModalOpen' : ''}`} aria-label="Signova full library">
        <header className="libraryTopBar">
          <div className="libraryTopLeftGroup">
            <div className="libraryTopIdentity">
              <span className="libraryLogoBadge" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                  <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                </svg>
              </span>
              <span className="libraryBrandTitle">Signova Library</span>
            </div>

            <div className="libraryHeaderDivider" aria-hidden="true" />

            <button
              type="button"
              className="libraryHeaderStatBtn"
              onClick={() => setActivePanel('drive')}
              aria-label="Open Progress page"
              title="View Learning Progress"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="20" x2="18" y2="10" />
                <line x1="12" y1="20" x2="12" y2="4" />
                <line x1="6" y1="20" x2="6" y2="14" />
              </svg>
              <span>
                <strong>{overallProgressPercent}%</strong>
                <small>Your Progress</small>
              </span>
            </button>

            <button
              type="button"
              className="libraryHeaderStatBtn"
              onClick={() => setActivePanel('learn')}
              aria-label="Open Learn page"
              title="Open 3D Sign Coach"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
              </svg>
              <span>
                <strong>{booksReadCount} / {libraryBooks.length || 3}</strong>
                <small>Books Read</small>
              </span>
            </button>
          </div>

          <div className="libraryTopActions">
            <label className="librarySearch">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                ref={searchInputRef}
                type="search"
                value={signSearch}
                onChange={(event) => setSignSearch(event.target.value)}
                placeholder="Search books, signs or topics..."
                aria-label="Search Signova library"
              />
              <kbd className="librarySearchShortcut">{query ? filteredSigns.length : 'Ctrl + K'}</kbd>
            </label>
          </div>
        </header>

        <nav className="libraryFilterTabs" aria-label="Book categories">
          {BOOK_CATEGORIES.map((cat) => {
            const active = selectedBookFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                className={`libraryFilterTab ${active ? 'isActiveTab' : ''}`}
                onClick={() => {
                  if (cat.id === 'community') {
                    setActivePanel('community');
                    return;
                  }
                  setSelectedBookFilter(cat.id);
                }}
              >
                <span>{cat.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="libraryContentGrid">
          <main className="libraryMainShelf">
            <section className="learningBookStage" aria-label="Interactive Signova learning books">
              <div className={`learningBookShelf ${libraryOpeningBookId ? 'hasOpeningBook' : ''}`} role="list">
                {visibleBooks.map((book, index) => {
                  const meta = bookCoverMeta(book);
                  return (
                    <motion.div
                      className={`learningBookCover ${meta.themeClass} ${openLibraryBookId === book.id ? 'activeLearningBook' : ''} ${libraryOpeningBookId === book.id ? 'openingLearningBook' : ''}`}
                      key={book.id}
                      layoutId={`signova-book-${book.id}`}
                      style={{ '--book-delay': `${index * 70}ms` }}
                      onClick={() => openLearningBook(book.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openLearningBook(book.id);
                        }
                      }}
                      aria-pressed={openLibraryBookId === book.id}
                    >
                      <div className="bookCardMainRow">
                        <div className={`bookThumb3D ${meta.themeClass}`} aria-hidden="true">
                          <span className="bookThumbSpine" />
                          <strong className="bookThumbLabel">{meta.badge}</strong>
                          <span className="bookThumbHand">{meta.hand}</span>
                        </div>
                        <div className="bookCardInfo">
                          <span className={`bookRibbon ${meta.themeClass}`}>{meta.tag}</span>
                          <strong className="bookTitleText">{book.coverTitle}</strong>
                          <small className="bookSubText">{book.subtitle}</small>
                        </div>
                      </div>
                      <div className="bookFooterRow">
                        <span className="bookLessonsMeta">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                            <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                          </svg>
                          <em>{book.pages.length} lessons</em>
                        </span>
                        <span className="bookOpenPill">Open Book →</span>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </section>

            {activeBookForContinue && (
              <section className="libraryContinueSection" aria-label="Continue Learning">
                <div className="libraryContinueHeader">
                  <span>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </svg>
                    <strong>Continue Learning</strong>
                  </span>
                  <button
                    type="button"
                    className="libraryViewAllLink"
                    onClick={() => setSelectedBookFilter('all')}
                  >
                    View All →
                  </button>
                </div>

                <div className="libraryContinueCard">
                  <div className={`bookThumb3D bookThumbMini ${continueMeta.themeClass}`} aria-hidden="true">
                    <span className="bookThumbSpine" />
                    <strong className="bookThumbLabel">{continueMeta.badge}</strong>
                    <span className="bookThumbHand">{continueMeta.hand}</span>
                  </div>
                  <div className="libraryContinueBody">
                    <strong>{activeBookForContinue.coverTitle}</strong>
                    <small>
                      {libAnalytics.hasStarted
                        ? `Lesson ${currentLessonNumber} · ${activeBookForContinue.pages?.[currentLessonNumber - 1]?.sign || libAnalytics.currentLessonSign || 'In progress'}`
                        : `Not started · ${activeBookForContinue.pages?.length || 0} lessons ready`}
                    </small>
                    <div className="libraryContinueProgressRow">
                      <div className="libraryContinueTrack">
                        <span style={{ width: `${continuePercent}%` }} />
                      </div>
                      <em>{continuePercent}%</em>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="libraryContinueBtn"
                    onClick={() => {
                      openLearningBook(activeBookForContinue.id);
                      setLibraryBookView('reader');
                    }}
                  >
                    {libAnalytics.hasStarted ? 'Continue Reading →' : 'Start Reading →'}
                  </button>
                </div>
              </section>
            )}
          </main>
        </div>
      </section>

      {openLibraryBook && currentLibraryBookPage && createPortal((
        <motion.div
          key={`signs-book-overlay-${openLibraryBook.id}`}
          className="signsBookOverlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.28 }}
          role="dialog"
          aria-modal="true"
          aria-label={`${openLibraryBook.title} opened`}
        >
          <motion.div
            className="signsBookBackdrop"
            onClick={closeLearningBook}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}
          />
          <motion.section
            key={`signs-book-modal-${openLibraryBook.id}-${libraryBookView}`}
            className={`signsBookModal ${openLibraryBook.tone} ${libraryBookView === 'reader' ? 'readerMode' : 'coverMode'}`}
            initial={{ y: 42, scale: 0.88, opacity: 0, rotateX: 8 }}
            animate={{ y: 0, scale: 1, opacity: 1, rotateX: 0, filter: 'none' }}
            transition={{ type: 'spring', stiffness: 220, damping: 24, mass: 0.85 }}
            style={{ filter: 'none' }}
          >
            <button type="button" className="signsBookClose" onClick={closeLearningBook} aria-label="Close book">×</button>
            {libraryBookView === 'cover' ? (
              <button type="button" className={`signsBookCoverModal ${openLibraryBook.tone}`} onClick={() => setLibraryBookView('reader')}>
                <span>{openLibraryBook.eyebrow}</span>
                <strong>{openLibraryBook.coverTitle}</strong>
                <i aria-hidden="true">{openLibraryBook.icon}</i>
                <p>{openLibraryBook.subtitle}</p>
                <em>{openLibraryBook.pages.length} lessons</em>
                <small>Click cover to open</small>
              </button>
            ) : (
              <article
                className={`signsBookReader3d ${libraryPageFlip ? `isFlipping ${libraryPageFlip}` : ''}`}
                ref={libraryReaderRef}
                aria-live="polite"
              >
                <button type="button" className="signsBookBack" onClick={() => setLibraryBookView('cover')} aria-label="Back to cover">←</button>
                <div className="signsBookStack leftStack" aria-hidden="true" />
                <div className="signsBookStack rightStack" aria-hidden="true" />
                <div className="signsBookSpine" aria-hidden="true" />
                <section className="signsBookPage signsBookLeftPage">
                  <span>{openLibraryBook.eyebrow}</span>
                  <div className="signBookHandArt" aria-hidden="true">
                    <b>{currentLibraryBookPage.sign.slice(0, 2).toUpperCase()}</b>
                    <i />
                  </div>
                  <h3>{currentLibraryBookPage.sign}</h3>
                  <p>{currentLibraryBookPage.usage}</p>
                  <button type="button" onClick={() => speak(currentLibraryBookPage.sign, currentLibraryBookPage.language)}>Practice sign</button>
                </section>
                <button type="button" className="signsBookPage signsBookRightPage" onClick={() => turnLibraryPage(1)} aria-label="Turn to next page">
                  <span>{nextLibraryBookPage?.language || currentLibraryBookPage.language}</span>
                  <div className="signBookHandArt nextHandArt" aria-hidden="true">
                    <b>{nextLibraryBookPage?.sign?.slice(0, 2).toUpperCase() || currentLibraryBookPage.sign.slice(0, 2).toUpperCase()}</b>
                    <i />
                  </div>
                  <h3>{nextLibraryBookPage?.sign || currentLibraryBookPage.sign}</h3>
                  <p>{nextLibraryBookPage?.usage || currentLibraryBookPage.usage}</p>
                  <small>Tap page for next</small>
                </button>
                <div className="turningPage" aria-hidden="true">
                  <span>{nextLibraryBookPage?.sign || currentLibraryBookPage.sign}</span>
                </div>
                <footer className="signsBookControls">
                  <button type="button" onClick={() => turnLibraryPage(-1)} disabled={libraryReaderPage === 0}>Previous</button>
                  <button type="button" onClick={() => speak(currentLibraryBookPage.sign, currentLibraryBookPage.language)}>Play Sign</button>
                  <span>{libraryReaderPage + 1} / {openLibraryBook.pages.length}</span>
                  <button type="button" onClick={() => turnLibraryPage(1)} disabled={libraryReaderPage >= openLibraryBook.pages.length - 1}>Next page</button>
                </footer>
              </article>
            )}
          </motion.section>
        </motion.div>
      ), document.body)}
    </>
  );
}