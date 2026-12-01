import React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';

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
  if (activePanel !== 'library') return null;

  return (
    <>
      <section className={`libraryDashboard ${openLibraryBook ? 'libraryDashboardModalOpen' : ''}`} aria-label="Signova full library">
        <header className="libraryTopBar">
          <div className="libraryTopIdentity">
            <span className="libraryBrandTitle">Signova Library</span>
            <small className="libraryBrandSub">Interactive Sign Books &amp; Visual Lessons</small>
          </div>
          <div className="libraryTopActions">
            <label className="librarySearch">
              <span className="librarySearchIcon" aria-hidden="true">
                <i />
              </span>
              <input
                type="search"
                value={signSearch}
                onChange={(event) => setSignSearch(event.target.value)}
                placeholder="Search signs and lessons"
                aria-label="Search Signova library"
              />
              <em>{filteredSigns.length}</em>
            </label>
            <button
              type="button"
              className="libraryIconButton libraryProgressShortcut"
              onClick={() => setActivePanel('drive')}
              aria-label="Open Progress page"
              title="View Learning Progress"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 3v18h18" />
                <path d="M7 14l4-4 4 3 5-6" />
              </svg>
              <small>Progress</small>
            </button>
            <button
              type="button"
              className="libraryIconButton libraryLearnShortcut"
              onClick={() => setActivePanel('learn')}
              aria-label="Open Learn page"
              title="Open 3D Sign Coach"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
              </svg>
              <small>Learn</small>
            </button>
          </div>
        </header>

        <section className="libraryHeroSpace libraryMinimalHero">
          <div className="libraryHeroCopy">
            <h2>What do you want to learn?</h2>
            <p>Choose a sign book below to browse letters, everyday words, or full sentences.</p>
          </div>
          <div className="libraryMinimalHeroRight">
            <div className="libraryHeroPills" aria-label="Library lesson counts">
              {libraryBooks.map((book) => (
                <span key={`stat-${book.id}`} className="libraryCountPill">
                  <b>{book.pages.length}</b> {book.eyebrow}
                </span>
              ))}
            </div>
            <button type="button" className="libraryStartBtn" onClick={() => openLearningBook('letters')}>
              Start reading
            </button>
          </div>
        </section>

        <div className="libraryContentGrid">
          <main className="libraryMainShelf">
            <section className="librarySectionHeader learningBooksHeader">
              <div>
                <strong>Sign Books</strong>
              </div>
              <small>Click any book to open the reader</small>
            </section>

            <section className="learningBookStage" aria-label="Interactive Signova learning books">
              <div className={`learningBookShelf ${libraryOpeningBookId ? 'hasOpeningBook' : ''}`} role="list">
                {libraryBooks.map((book, index) => (
                  <motion.button
                    type="button"
                    className={`learningBookCover ${book.tone} ${openLibraryBookId === book.id ? 'activeLearningBook' : ''} ${libraryOpeningBookId === book.id ? 'openingLearningBook' : ''}`}
                    key={book.id}
                    onClick={() => openLearningBook(book.id)}
                    layoutId={`signova-book-${book.id}`}
                    style={{ '--book-delay': `${index * 90}ms` }}
                    aria-pressed={openLibraryBookId === book.id}
                  >
                    <span className="bookSpine" aria-hidden="true" />
                    <span className="bookRibbon" aria-hidden="true">{book.eyebrow}</span>
                    <div className="bookEmblem" aria-hidden="true">
                      <i>{book.icon}</i>
                    </div>
                    <strong className="bookTitleText">{book.coverTitle}</strong>
                    <small className="bookSubText">{book.subtitle}</small>
                    <div className="bookFooterRow">
                      <em>{book.pages.length} lessons</em>
                      <span className="bookOpenPill">Open book →</span>
                    </div>
                  </motion.button>
                ))}
              </div>
            </section>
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