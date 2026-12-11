import React from 'react';
import { Search, Star, X } from 'lucide-react';
import { SummaryViewMode, TopicRollup } from '../domain/types';

interface SummaryToolbarProps {
  viewMode: SummaryViewMode;
  articleTotal: number;
  topicTotal: number;
  topics: TopicRollup[];
  topicFilterId: string;
  searchQuery: string;
  starredCount: number;
  showOnlyStarred: boolean;
  flatSectionsOnly?: boolean;
  onChangeViewMode: (mode: SummaryViewMode) => void;
  onChangeTopicFilter: (topicId: string) => void;
  onChangeSearchQuery: (q: string) => void;
  onToggleShowOnlyStarred: () => void;
}

export const SummaryToolbar: React.FC<SummaryToolbarProps> = ({
  viewMode,
  articleTotal,
  topicTotal,
  topics,
  topicFilterId,
  searchQuery,
  starredCount,
  showOnlyStarred,
  flatSectionsOnly = false,
  onChangeViewMode,
  onChangeTopicFilter,
  onChangeSearchQuery,
  onToggleShowOnlyStarred,
}) => {
  return (
    <div className="summary-toolbar">
      {!flatSectionsOnly && (
        <div
          className="segmented-toggle"
          role="tablist"
          aria-label="Summary grouping level"
        >
          <button
            type="button"
            role="tab"
            className="seg-btn"
            aria-selected={viewMode === 'articles'}
            onClick={() => onChangeViewMode('articles')}
          >
            Sections ({articleTotal})
          </button>
          <button
            type="button"
            role="tab"
            className="seg-btn"
            aria-selected={viewMode === 'topics'}
            onClick={() => onChangeViewMode('topics')}
          >
            Broad Topics ({topicTotal})
          </button>
        </div>
      )}

      <div className="search-box-wrap">
        <Search
          size={19}
          color="var(--text-muted)"
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '0.8rem',
            top: '50%',
            transform: 'translateY(-50%)',
            pointerEvents: 'none',
          }}
        />
        <input
          type="search"
          className="search-input"
          placeholder="Search sections, genes (MTHFR), or keywords (histamine, B12)..."
          aria-label="Search sections, genes, RS IDs, or keywords"
          value={searchQuery}
          onChange={(e) => onChangeSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onChangeSearchQuery('')}
            aria-label="Clear search"
            style={{
              position: 'absolute',
              right: '0.45rem',
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '0.35rem',
              color: 'var(--text-muted)',
              display: 'inline-flex',
            }}
          >
            <X size={18} />
          </button>
        )}
      </div>

      {viewMode === 'articles' && topics.length > 1 && (
        <select
          className="select-input"
          aria-label="Filter by broad topic category"
          value={topicFilterId}
          onChange={(e) => onChangeTopicFilter(e.target.value)}
        >
          <option value="ALL">All Topic Categories ({topics.length})</option>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title} ({t.articleCount})
            </option>
          ))}
        </select>
      )}

      <button
        type="button"
        className={`btn ${showOnlyStarred ? 'btn-accent' : 'btn-secondary'}`}
        aria-pressed={showOnlyStarred}
        onClick={onToggleShowOnlyStarred}
        title="Filter to sections you starred for your coaching session"
      >
        <Star
          size={18}
          fill={showOnlyStarred || starredCount > 0 ? '#d99b16' : 'none'}
          color={showOnlyStarred || starredCount > 0 ? '#b56a12' : 'currentColor'}
          aria-hidden="true"
        />
        <span>Focus List ({starredCount})</span>
      </button>
    </div>
  );
};
