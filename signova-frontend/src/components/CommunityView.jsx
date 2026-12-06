import React, { useMemo, useRef, useState } from 'react';
import { CommunityActionIcon, CommunityFeedVideo } from './AppPresentation';
import { rankAndFilterItems, useDebouncedValue } from '../features/search/smartSearch';

const FILTER_META = [
  { id: 'For You', icon: '★' },
  { id: 'Reels', icon: '▶' },
  { id: 'Following', icon: '👥' },
  { id: 'ISL', icon: '🌐' },
  { id: 'ASL', icon: '🌐' },
  { id: 'Emergency', icon: '🛡' },
  { id: 'Daily Use', icon: '☀' },
];

export default function CommunityView({
  communityNotificationsOpen,
  setCommunityNotificationsOpen,
  communityNotifications = [],
  setDismissedCommunityNotificationIds,
  setActivePanel,
  communityProfile = {},
  isSignovaProActive,
  communityAvatarOpen,
  setCommunityAvatarOpen,
  communityAvatarInitials = 'S',
  signovaProBadgeLabel,
  communityFeedTabsRef,
  communityFeedFilter,
  setCommunityFeedFilter,
  visibleCommunityPosts = [],
  toggleCommunityCreatorFollow,
  communityPostMenu,
  setCommunityPostMenu,
  downloadCommunityPost,
  authenticatedFirebaseUser,
  deleteCommunityPost,
  handleCommunityPostReport,
  setStatus,
  toggleCommunityPostLike,
  showCommunityPostLikes,
  openCommunityPostComments,
  shareCommunityPost,
  communityLikeDetails = {},
  communityComposerMedia,
  communityComposerReview = { stage: 'idle', checks: [], suggestions: [], confirmed: false },
  setCommunityComposerReview,
  communityDraft = '',
  setCommunityDraft,
  communityUpload = { stage: 'idle', progress: 0 },
  cancelCommunityUpload,
  publishCommunityPost,
  communityComposerKind,
  setCommunityComposerKind,
  communityComposerFileInputRef,
  addCommunityComposerMedia,
  topContributors = [],
  trendingSigns = [],
  setCommunityComposerMedia,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSection, setExpandedSection] = useState(null); // null | 'popular' | 'actions' | 'creators' | 'topics'
  const [composerOpen, setComposerOpen] = useState(false);
  const [bookmarkedIds, setBookmarkedIds] = useState({});
  const [followedCreators, setFollowedCreators] = useState({});
  const [creatorPageIndex, setCreatorPageIndex] = useState(0);

  const popularTrackRef = useRef(null);
  const creatorsTrackRef = useRef(null);
  const topicsTrackRef = useRef(null);
  const popularSectionRef = useRef(null);

  const debouncedQuery = useDebouncedValue(searchQuery, 150);
  const normalizedQuery = debouncedQuery.trim().toLowerCase();

  const filteredPosts = useMemo(() => (
    rankAndFilterItems(
      visibleCommunityPosts,
      normalizedQuery,
      (post) => [post.sign, post.text, post.name, ...(post.tags || [])],
    )
  ), [normalizedQuery, visibleCommunityPosts]);

  const popularCards = useMemo(() => {
    const base = visibleCommunityPosts.map((post) => ({
      id: post.id,
      title: post.sign || post.text || 'Community Sign',
      duration: post.duration || '00:45',
      likes: String(post.stats?.likes || 0),
      mediaUrl: post.thumbnailUrl || post.mediaUrl,
      mediaType: post.mediaType,
      tone: 'indigo',
      emoji: '🤟',
      tag: post.tags?.[0] || 'Sign',
      post,
    }));
    return rankAndFilterItems(base, normalizedQuery, (card) => [card.title, card.tag]);
  }, [normalizedQuery, visibleCommunityPosts]);

  const reelPosts = useMemo(
    () => filteredPosts.filter((post) => post.contentKind === 'reel' || post.mediaType === 'video'),
    [filteredPosts],
  );

  const creatorsList = useMemo(() => {
    const base = topContributors.length
      ? topContributors
      : [{
          name: communityProfile?.name || 'Signova Creator',
          avatar: communityAvatarInitials || 'S',
          signsCreated: visibleCommunityPosts.filter((p) => p.authorUid === authenticatedFirebaseUser?.uid).length,
          label: communityProfile?.role || 'Community Member',
        }];
    return rankAndFilterItems(base, normalizedQuery, (creator) => [creator.name, creator.label]);
  }, [authenticatedFirebaseUser?.uid, communityAvatarInitials, communityProfile?.name, communityProfile?.role, normalizedQuery, topContributors, visibleCommunityPosts]);

  const topicsList = useMemo(() => {
    const base = trendingSigns.map((sign) => `#${String(sign.title || '').replace(/\s+/g, '')}`);
    return rankAndFilterItems(base, normalizedQuery, (topic) => [topic]);
  }, [normalizedQuery, trendingSigns]);

  function scrollCarousel(ref, direction) {
    const node = ref.current;
    if (!node) return;
    const step = Math.max(220, Math.round(node.clientWidth * 0.72));
    node.scrollBy({ left: direction * step, behavior: 'smooth' });
  }

  function toggleBookmark(id) {
    setBookmarkedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function toggleFollowCreator(name) {
    setFollowedCreators((prev) => ({ ...prev, [name]: !prev[name] }));
  }

  function openQuickComposer(kind = 'post') {
    setCommunityComposerKind?.(kind);
    setComposerOpen(true);
    if (kind === 'reel' || kind === 'media') {
      setTimeout(() => communityComposerFileInputRef?.current?.click(), 80);
    }
  }

  return (
    <section className="communityPage communityMinimalShell" aria-label="Signova community dashboard">
      <input
        ref={communityComposerFileInputRef}
        type="file"
        accept={communityComposerKind === 'reel' ? 'video/*' : 'image/*,video/*'}
        onChange={(event) => {
          addCommunityComposerMedia?.(event);
          setComposerOpen(true);
        }}
        style={{ display: 'none' }}
      />

      {/* Top Header Bar */}
      <header className="communityTopBar">
        <div className="communityBrandLeft">
          <span className="communityBrandIcon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </span>
          <strong className="communityBrandName">Signova</strong>
          <span className="communityHeaderDivider" aria-hidden="true" />
          <span className="communityBrandSub">Community Content</span>
        </div>

        <div className="communityHeaderActions">
          <label className="communitySearchBar">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search content..."
              aria-label="Search community content"
            />
          </label>

          {/* Create Icon Button near Bell Icon (opens original 4-step Create Sign flow) */}
          <button
            type="button"
            className="communityHeaderCreateIconBtn"
            onClick={() => {
              setCommunityNotificationsOpen?.(false);
              setActivePanel('communityCreate');
            }}
            aria-label="Create community sign"
            title="Create community sign"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="5" />
              <line x1="12" y1="8" x2="12" y2="16" />
              <line x1="8" y1="12" x2="16" y2="12" />
            </svg>
          </button>

          {/* Bell Icon */}
          <div className="communityNotificationWrap">
            <button
              type="button"
              className={communityNotificationsOpen ? 'communityIconButton activeCommunityNotification' : 'communityIconButton'}
              aria-label="Notifications"
              aria-expanded={communityNotificationsOpen}
              onClick={() => setCommunityNotificationsOpen((open) => !open)}
            >
              {communityNotifications.length > 0 && (
                <span className="notificationDot">{Math.min(99, communityNotifications.length)}</span>
              )}
              <span className="communityBellIcon" aria-hidden="true"><i /></span>
            </button>

            {communityNotificationsOpen && (
              <div className="communityNotificationPanel" role="dialog" aria-label="Community notifications">
                <div className="communityNotificationHeader">
                  <span>Notifications</span>
                  <div>
                    <button
                      type="button"
                      className="clearCommunityNotifications"
                      onClick={() => setDismissedCommunityNotificationIds?.((ids) => [...new Set([...ids, ...communityNotifications.map((item) => item.id)])])}
                      aria-label="Clear all notifications"
                      disabled={!communityNotifications.length}
                    >
                      <i aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => setCommunityNotificationsOpen(false)} aria-label="Close notifications">×</button>
                  </div>
                </div>
                <div className="communityNotificationList">
                  {communityNotifications.length ? communityNotifications.map((item) => (
                    <button type="button" className={`communityNotificationItem ${item.tone}`} key={item.id}>
                      <span>{item.icon}</span>
                      <strong>{item.title}</strong>
                      <small>{item.detail}</small>
                    </button>
                  )) : (
                    <p className="communityNotificationEmpty">No real notifications yet.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Community Public Profile Avatar (opens category-wise posts page) */}
          <div className="communityAvatarWrap">
            <button
              type="button"
              className={`communityAvatarBtn ${isSignovaProActive ? 'isProAvatar' : ''}`}
              aria-label="Open public creator profile"
              title="Open Community Public Profile"
              onClick={() => {
                setCommunityNotificationsOpen?.(false);
                setCommunityAvatarOpen?.(false);
                setActivePanel('publicProfile');
              }}
            >
              {communityProfile?.avatarImage
                ? <img src={communityProfile.avatarImage} alt="" />
                : <span>{communityAvatarInitials}</span>}
              {isSignovaProActive && <b className="communityProMark" aria-label={signovaProBadgeLabel}>PRO</b>}
            </button>
          </div>
        </div>
      </header>

      {/* Filter Pills */}
      <nav ref={communityFeedTabsRef} className="communityFeedTabs" aria-label="Community feed filters">
        {FILTER_META.map(({ id, icon }) => (
          <button
            type="button"
            className={communityFeedFilter === id ? 'activeFeedTab' : ''}
            key={id}
            onClick={() => {
              setExpandedSection(null);
              setCommunityFeedFilter(id);
            }}
          >
            <span className="communityFilterIcon" aria-hidden="true">{icon}</span>
            <span>{id}</span>
          </button>
        ))}
      </nav>

      {/* Full-Page See All Expanded View */}
      {expandedSection ? (
        <section className="communityExpandedPage" aria-label="Expanded community section">
          <div className="communityExpandedHeader">
            <button type="button" className="communityBackBtn" onClick={() => setExpandedSection(null)}>
              ← Back to Community
            </button>
            <strong>
              {expandedSection === 'popular' && 'Popular in Community'}
              {expandedSection === 'actions' && 'Quick Actions & Create'}
              {expandedSection === 'creators' && 'Discover Creators'}
              {expandedSection === 'topics' && 'Trending Topics'}
            </strong>
          </div>

          {expandedSection === 'popular' && (
            <div className="communityExpandedGrid">
              {popularCards.map((card) => (
                <article className="communityMediaCard" key={card.id}>
                  <div className={`communityMediaThumb tone-${card.tone}`}>
                    {card.mediaUrl ? (
                      card.mediaType === 'video'
                        ? <CommunityFeedVideo src={card.mediaUrl} label={card.title} />
                        : <img src={card.mediaUrl} alt={card.title} loading="lazy" />
                    ) : (
                      <span className="communityThumbEmoji" aria-hidden="true">{card.emoji}</span>
                    )}
                    <span className="communityDurationBadge">{card.duration}</span>
                  </div>
                  <div className="communityMediaBody">
                    <strong>{card.title}</strong>
                    <div className="communityMediaFooter">
                      <span>♡ {card.likes}</span>
                      <button type="button" onClick={() => toggleBookmark(card.id)} aria-label="Bookmark">
                        {bookmarkedIds[card.id] ? '🔖' : '🏷'}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {expandedSection === 'actions' && (
            <div className="communityExpandedActionsGrid">
              {[
                ['🎬', 'Create Reel', 'Record or upload a short vertical sign reel.', () => openQuickComposer('reel')],
                ['📤', 'Upload Media', 'Share sign videos or reference photos.', () => openQuickComposer('media')],
                ['✏️', 'Write Post', 'Share a sign tip, question, or announcement.', () => openQuickComposer('post')],
                ['👥', 'Join Community', 'Explore Signova Groups & discussions.', () => setActivePanel('communityGroups')],
                ['✦', 'Create Verified Sign', 'Open the 4-step Sign Studio.', () => setActivePanel('communityCreate')],
              ].map(([icon, title, desc, onClick]) => (
                <button type="button" className="communityExpandedActionTile" onClick={onClick} key={title}>
                  <span>{icon}</span>
                  <strong>{title}</strong>
                  <small>{desc}</small>
                </button>
              ))}
            </div>
          )}

          {expandedSection === 'creators' && (
            <div className="communityExpandedCreatorsGrid">
              {creatorsList.map((creator) => {
                const isFollowing = Boolean(followedCreators[creator.name]);
                return (
                  <div className="communityExpandedCreatorCard" key={creator.name}>
                    <span className="communityCreatorCircle">{creator.avatar || creator.name?.charAt(0)}</span>
                    <div>
                      <strong>{creator.name}</strong>
                      <small>{creator.followers || `${creator.signsCreated || 0} signs`} · {creator.label || 'Signer'}</small>
                    </div>
                    <button
                      type="button"
                      className={isFollowing ? 'isFollowingBtn' : 'followPillBtn'}
                      onClick={() => toggleFollowCreator(creator.name)}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {expandedSection === 'topics' && (
            <div className="communityExpandedTopicsGrid">
              {topicsList.map((topic) => (
                <button
                  type="button"
                  className="communityTopicPillLarge"
                  key={topic}
                  onClick={() => {
                    setSearchQuery(topic.replace('#', ''));
                    setExpandedSection(null);
                  }}
                >
                  {topic}
                </button>
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="communitySocialLayout">
          {/* Left Main Feed & Carousels */}
          <main className="communityFeed communitySocialFeed" aria-label="Community sign feed">
            {/* Hero Welcome Card */}
            {!filteredPosts.length && (
              <section className="communityHeroCard">
                <div className="communityHeroVisual" aria-hidden="true">
                  <img src="/signova-auth-avatar-learning.png" alt="" />
                </div>
                <div className="communityHeroCopy">
                  <span className="communityHeroBadge">👥 Join the Community</span>
                  <h2>Your Signova Community feed is ready!</h2>
                  <p>No posts yet. Follow creators, explore content, or create your own.</p>
                  <div className="communityHeroBtns">
                    <button
                      type="button"
                      className="communityHeroPrimary"
                      onClick={() => popularSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    >
                      Explore Content →
                    </button>
                    <button
                      type="button"
                      className="communityHeroSecondary"
                      onClick={() => openQuickComposer('post')}
                    >
                      Create Post
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Live Community Posts */}
            {filteredPosts.length > 0 && (
              <div className="communityPostStream" aria-label="Scrollable community posts">
                {filteredPosts.map((post) => (
                  <article className={`feedPostCard communitySocialPost ${post.mediaType === 'video' ? 'communityVideoPost' : ''}`} key={post.id}>
                    <header className="socialPostHeader">
                      <span className={`communityAvatar socialCreatorAvatar avatarTone-${post.avatarTone || 'cyan'}`}>
                        {post.avatarImage ? <img src={post.avatarImage} alt="" /> : post.avatar}
                      </span>
                      <div>
                        <strong>
                          {post.name}
                          <span className="verifiedCreatorMark" aria-label="Verified creator">✓</span>
                          {(post.isPremium || (isSignovaProActive && post.username === communityProfile?.username)) && (
                            <span className="socialProCreatorMark" aria-label={signovaProBadgeLabel || 'Signova Pro member'}>PRO</span>
                          )}
                        </strong>
                        <small>{post.username || '@signova.creator'} · {post.level} · {post.time}</small>
                      </div>
                      <button
                        type="button"
                        className={post.following ? 'followCreatorButton followingCreatorButton' : 'followCreatorButton'}
                        onClick={() => toggleCommunityCreatorFollow?.(post.id)}
                      >
                        {post.following ? 'Following' : 'Follow'}
                      </button>
                      <div className="communityPostMenuWrap">
                        <button
                          type="button"
                          className="postMoreButton"
                          aria-label="More post options"
                          aria-expanded={communityPostMenu?.postId === post.id}
                          onClick={() => setCommunityPostMenu?.((menu) => (menu.postId === post.id ? { postId: '', reportOpen: false } : { postId: post.id, reportOpen: false }))}
                        >
                          •••
                        </button>
                        {communityPostMenu?.postId === post.id && (
                          <div className="communityPostOptionsMenu" role="menu">
                            <button type="button" role="menuitem" onClick={() => downloadCommunityPost?.(post)}>Download</button>
                            {post.authorUid === authenticatedFirebaseUser?.uid && (
                              <button type="button" role="menuitem" className="dangerPostOption" onClick={() => deleteCommunityPost?.(post)}>Delete post</button>
                            )}
                            <button type="button" role="menuitem" onClick={() => handleCommunityPostReport?.(post, 'remove')}>Hide this post</button>
                          </div>
                        )}
                      </div>
                    </header>

                    <div className="communityPostCopy">
                      <strong>{post.sign}</strong>
                      <p>{post.text}</p>
                    </div>

                    {post.mediaUrl && (
                      <div className={`communityPostMedia ${post.mediaType === 'video' ? 'communityVideoPostMedia' : ''}`}>
                        {post.mediaType === 'video' ? (
                          <CommunityFeedVideo src={post.mediaUrl} poster={post.thumbnailUrl} label={`${post.name} posted ${post.sign} video`} />
                        ) : (
                          <img src={post.mediaUrl} alt={`${post.name} demonstrating ${post.sign}`} loading="lazy" decoding="async" />
                        )}
                      </div>
                    )}

                    <div className="postActions socialPostActions">
                      <button type="button" className={post.liked ? 'activePostAction' : ''} onClick={() => toggleCommunityPostLike?.(post.id)}>
                        <CommunityActionIcon type="like" active={post.liked} />
                        <span className="socialActionText">{post.liked ? 'Liked' : 'Like'}</span>
                        <strong onClick={(e) => { e.stopPropagation(); showCommunityPostLikes?.(post.id); }}>{post.stats?.likes?.toLocaleString() || 0}</strong>
                      </button>
                      <button type="button" onClick={() => openCommunityPostComments?.(post)}>
                        <CommunityActionIcon type="comment" />
                        <span className="socialActionText">Comment</span>
                        <strong>{post.stats?.comments?.toLocaleString() || 0}</strong>
                      </button>
                      <button type="button" onClick={() => shareCommunityPost?.(post.id)}>
                        <CommunityActionIcon type="share" />
                        <span className="socialActionText">Share</span>
                        <strong>{post.stats?.shares?.toLocaleString() || 0}</strong>
                      </button>
                    </div>
                    {communityLikeDetails?.postId === post.id && (
                      <div className="communityLiveLikes" aria-live="polite">
                        <span>Live likes</span>
                        {communityLikeDetails.loading
                          ? <small>Loading recorded likes…</small>
                          : communityLikeDetails.likes?.length
                            ? communityLikeDetails.likes.map((like) => <small key={like.userId}><b>{like.name}</b></small>)
                            : <small>No recorded likes yet.</small>}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}

            {/* Reels Dedicated Feed when Reels Tab is Active */}
            {communityFeedFilter === 'Reels' && (
              <section className="communityReelsSection" aria-label="Signova Reels">
                <div className="communitySectionRowHead">
                  <div className="communitySectionTitleLeft">
                    <span className="communitySectionIconPurple" aria-hidden="true">▶</span>
                    <strong>Sign Reels</strong>
                  </div>
                  <button type="button" className="communityHeroSecondary" onClick={() => openQuickComposer('reel')}>
                    + Create Reel
                  </button>
                </div>
                {reelPosts.length > 0 ? (
                  <div className="communityReelsGrid">
                    {reelPosts.map((reel) => (
                      <article className="communityReelCard" key={reel.id}>
                        <div className="communityReelVideoBox">
                          <CommunityFeedVideo src={reel.mediaUrl} poster={reel.thumbnailUrl} label={`${reel.name} reel`} />
                          {reel.duration && <span className="communityDurationBadge">{reel.duration}</span>}
                        </div>
                        <div className="communityReelMeta">
                          <strong>{reel.sign || reel.text || 'Sign Reel'}</strong>
                          <small>{reel.name} · {reel.stats?.likes || 0} likes</small>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="communitySectionEmptyState">
                    <p>No vertical sign reels published yet. Record or upload the first reel!</p>
                    <button type="button" className="communityHeroPrimary" onClick={() => openQuickComposer('reel')}>
                      Create Reel →
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* Apple Music-Style Horizontal Swipeable Row: Popular in Community */}
            <section ref={popularSectionRef} className="communityCarouselSection" aria-label="Popular in Community">
              <div className="communitySectionRowHead">
                <div className="communitySectionTitleLeft">
                  <span className="communitySectionIconPurple" aria-hidden="true">▶</span>
                  <strong>Popular in Community</strong>
                </div>
                {popularCards.length > 0 && (
                  <button type="button" className="communitySeeAllLink" onClick={() => setExpandedSection('popular')}>
                    See All →
                  </button>
                )}
              </div>

              {popularCards.length > 0 ? (
                <div className="communityCarouselWrap">
                  <button
                    type="button"
                    className="communityCarouselArrow left"
                    onClick={() => scrollCarousel(popularTrackRef, -1)}
                    aria-label="Scroll left"
                  >
                    ‹
                  </button>
                  <div ref={popularTrackRef} className="communityHorizontalTrack">
                    {popularCards.map((card) => (
                      <article className="communityMediaCard" key={card.id}>
                        <div className={`communityMediaThumb tone-${card.tone}`}>
                          {card.mediaUrl ? (
                            card.mediaType === 'video'
                              ? <CommunityFeedVideo src={card.mediaUrl} label={card.title} />
                              : <img src={card.mediaUrl} alt={card.title} loading="lazy" />
                          ) : (
                            <span className="communityThumbEmoji" aria-hidden="true">{card.emoji}</span>
                          )}
                          <span className="communityDurationBadge">{card.duration}</span>
                        </div>
                        <div className="communityMediaBody">
                          <strong>{card.title}</strong>
                          <div className="communityMediaFooter">
                            <span>♡ {card.likes}</span>
                            <button type="button" onClick={() => toggleBookmark(card.id)} aria-label="Bookmark">
                              {bookmarkedIds[card.id] ? '🔖' : '🏷'}
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="communityCarouselArrow right"
                    onClick={() => scrollCarousel(popularTrackRef, 1)}
                    aria-label="Scroll right"
                  >
                    ›
                  </button>
                </div>
              ) : (
                <div className="communitySectionEmptyState">
                  <p>No live community posts yet. Share your first verified sign demonstration or reel.</p>
                  <button type="button" className="communityHeroSecondary" onClick={() => setActivePanel('communityCreate')}>
                    Create Verified Sign
                  </button>
                </div>
              )}
            </section>
          </main>

          {/* Right Discovery Sidebar */}
          <aside className="communityDiscoveryRail" aria-label="Community quick actions and discovery">
            {/* Quick Actions Card */}
            <section className="communitySideCard">
              <div className="communitySideHead">
                <div className="communitySideTitleGroup">
                  <span className="communitySideTitleIcon" aria-hidden="true">⚡</span>
                  <strong>Quick Actions</strong>
                </div>
                <button type="button" className="communitySeeAllLink" onClick={() => setExpandedSection('actions')}>
                  See All →
                </button>
              </div>
              <div className="communityQuickActionsGrid">
                <button type="button" className="communityQuickTile" onClick={() => openQuickComposer('reel')}>
                  <span className="communityQuickCircleIcon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                      <circle cx="12" cy="13" r="4" />
                    </svg>
                  </span>
                  <small>Create Reel</small>
                </button>
                <button type="button" className="communityQuickTile" onClick={() => openQuickComposer('media')}>
                  <span className="communityQuickCircleIcon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>
                  </span>
                  <small>Upload Media</small>
                </button>
                <button type="button" className="communityQuickTile" onClick={() => openQuickComposer('post')}>
                  <span className="communityQuickCircleIcon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                    </svg>
                  </span>
                  <small>Write Post</small>
                </button>
                <button type="button" className="communityQuickTile" onClick={() => setActivePanel('communityGroups')}>
                  <span className="communityQuickCircleIcon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                  </span>
                  <small>Join Community</small>
                </button>
              </div>
            </section>

            {/* Discover Creators Carousel Card */}
            <section className="communitySideCard">
              <div className="communitySideHead">
                <strong>👥 Discover Creators</strong>
                <button type="button" className="communitySeeAllLink" onClick={() => setExpandedSection('creators')}>
                  See All →
                </button>
              </div>

              <div className="communitySideCarouselWrap">
                <button
                  type="button"
                  className="communitySideArrow"
                  onClick={() => {
                    scrollCarousel(creatorsTrackRef, -1);
                    setCreatorPageIndex((idx) => Math.max(0, idx - 1));
                  }}
                  aria-label="Previous creator"
                >
                  ‹
                </button>
                <div ref={creatorsTrackRef} className="communityCreatorsTrack">
                  {creatorsList.map((creator) => {
                    const isFollowing = Boolean(followedCreators[creator.name]);
                    return (
                      <div className="communityCreatorSlide" key={creator.name}>
                        <span className="communityCreatorCircle">{creator.avatar || creator.name?.charAt(0)}</span>
                        <div className="communityCreatorMeta">
                          <strong>{creator.name}</strong>
                          <small>{creator.followers || `${creator.signsCreated || 0} signs`} · {creator.label || 'Signer'}</small>
                        </div>
                        <button
                          type="button"
                          className={isFollowing ? 'isFollowingBtn' : 'followPillBtn'}
                          onClick={() => toggleFollowCreator(creator.name)}
                        >
                          {isFollowing ? 'Following' : 'Follow'}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="communitySideArrow"
                  onClick={() => {
                    scrollCarousel(creatorsTrackRef, 1);
                    setCreatorPageIndex((idx) => Math.min(Math.max(0, creatorsList.length - 1), idx + 1));
                  }}
                  aria-label="Next creator"
                >
                  ›
                </button>
              </div>

              <div className="communityCarouselDots" aria-hidden="true">
                {(creatorsList.length > 1 ? creatorsList.slice(0, 4) : [0, 1, 2]).map((item, idx) => (
                  <i key={item?.name || idx} className={idx === creatorPageIndex ? 'activeDot' : ''} />
                ))}
              </div>
            </section>

            {/* Trending Topics Horizontal Swipe Card */}
            <section className="communitySideCard">
              <div className="communitySideHead">
                <strong>🔥 Trending Topics</strong>
                <button type="button" className="communitySeeAllLink" onClick={() => setExpandedSection('topics')}>
                  See All →
                </button>
              </div>

              {topicsList.length > 0 ? (
                <div className="communitySideCarouselWrap">
                  <button
                    type="button"
                    className="communitySideArrow"
                    onClick={() => scrollCarousel(topicsTrackRef, -1)}
                    aria-label="Scroll topics left"
                  >
                    ‹
                  </button>
                  <div ref={topicsTrackRef} className="communityTopicsTrack">
                    {topicsList.map((topic) => (
                      <button
                        type="button"
                        className="communityTopicChip"
                        key={topic}
                        onClick={() => setSearchQuery(topic.replace('#', ''))}
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="communitySideArrow"
                    onClick={() => scrollCarousel(topicsTrackRef, 1)}
                    aria-label="Scroll topics right"
                  >
                    ›
                  </button>
                </div>
              ) : (
                <p className="communitySideEmptyHint">No trending topics yet — publish a sign to start a trend.</p>
              )}
            </section>
          </aside>
        </div>
      )}

      {/* Clean Post / Upload Modal triggered by + Create, Write Post, or Create Post */}
      {composerOpen && (
        <div
          className="communityComposerOverlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setComposerOpen(false);
          }}
        >
          <section className="communityComposerModal" role="dialog" aria-modal="true" aria-label="Create community post">
            <header className="communityComposerModalHead">
              <strong>Create Community Post</strong>
              <button type="button" onClick={() => setComposerOpen(false)} aria-label="Close composer">×</button>
            </header>

            <textarea
              value={communityDraft}
              onChange={(event) => setCommunityDraft?.(event.target.value)}
              placeholder="Write a caption or sign note..."
              rows={4}
              maxLength={600}
            />

            {communityComposerMedia && (
              <div className="communityComposerPreviewRow">
                <span>📎 {communityComposerMedia.name}</span>
                <button type="button" onClick={() => setCommunityComposerMedia?.(null)}>Remove</button>
              </div>
            )}

            {communityComposerMedia && communityComposerReview?.stage === 'ready' && (
              <label className="communityComposerCheck">
                <input
                  type="checkbox"
                  checked={Boolean(communityComposerReview.confirmed)}
                  onChange={(event) => setCommunityComposerReview?.((review) => ({ ...review, confirmed: event.target.checked }))}
                />
                <span>I reviewed the caption, consent, and media quality.</span>
              </label>
            )}

            {communityUpload?.stage && communityUpload.stage !== 'idle' && (
              <div className="communityUploadBar">
                <span>{communityUpload.stage === 'uploading' ? `Uploading ${communityUpload.progress}%` : communityUpload.stage}</span>
                {communityUpload.stage === 'uploading' && (
                  <button type="button" onClick={cancelCommunityUpload}>Cancel</button>
                )}
              </div>
            )}

            <div className="communityComposerModalFoot">
              <div className="communityComposerModalLeft">
                <button type="button" onClick={() => communityComposerFileInputRef?.current?.click()}>
                  Add Media
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setComposerOpen(false);
                    setActivePanel('communityCreate');
                  }}
                >
                  Open Sign Studio
                </button>
              </div>
              <button
                type="button"
                className="communityHeroPrimary"
                disabled={communityUpload?.stage === 'uploading' || !communityDraft.trim() || (communityComposerMedia && !communityComposerReview?.confirmed)}
                onClick={() => {
                  publishCommunityPost?.();
                  setComposerOpen(false);
                }}
              >
                Publish →
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
