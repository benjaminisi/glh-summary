import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { openPdfDocument } from '../domain/pdfjsSetup';
import { ScoredSummaryItem } from '../domain/types';

interface PdfSectionViewerModalProps {
  item: ScoredSummaryItem;
  pdfBytes: Uint8Array | null;
  totalPages: number;
  hasStoredFileHandle: boolean;
  onRequestReloadHandle: () => Promise<Uint8Array | null>;
  onClose: () => void;
}

export const PdfSectionViewerModal: React.FC<PdfSectionViewerModalProps> = ({
  item,
  pdfBytes,
  totalPages,
  hasStoredFileHandle,
  onRequestReloadHandle,
  onClose,
}) => {
  const [currentPage, setCurrentPage] = useState<number>(item.startPage);
  const [scale, setScale] = useState<number>(1.35);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [markerTopPx, setMarkerTopPx] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  // Close on Escape key
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;

    const renderPage = async () => {
      if (!pdfBytes) return;
      setIsRendering(true);
      setRenderError(null);

      try {
        const doc = await openPdfDocument(pdfBytes);
        const page = await doc.getPage(currentPage);
        if (cancelled) {
          await doc.destroy();
          return;
        }

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssViewport = page.getViewport({ scale });
        const renderViewport = page.getViewport({ scale: scale * dpr });

        const canvas = canvasRef.current;
        if (canvas) {
          canvas.width = Math.floor(renderViewport.width);
          canvas.height = Math.floor(renderViewport.height);
          canvas.style.width = `${Math.floor(cssViewport.width)}px`;
          canvas.style.height = `${Math.floor(cssViewport.height)}px`;

          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({
              canvasContext: ctx,
              viewport: renderViewport,
            }).promise;
          }
        }

        if (!cancelled) {
          if (currentPage === item.startPage) {
            const topPx = Math.max(0, item.headingYTopViewport * scale);
            setMarkerTopPx(topPx);
            requestAnimationFrame(() => {
              if (scrollerRef.current) {
                scrollerRef.current.scrollTop = Math.max(0, topPx - 48);
              }
            });
          } else {
            setMarkerTopPx(null);
            if (scrollerRef.current) {
              scrollerRef.current.scrollTop = 0;
            }
          }
        }

        await doc.destroy();
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error ? err.message : 'Unable to display PDF page in viewer.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsRendering(false);
        }
      }
    };

    renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, currentPage, scale, item]);

  const spansPages =
    item.endPage > item.startPage
      ? `Pages ${item.startPage}–${item.endPage}`
      : `Page ${item.startPage}`;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-viewer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel modal-panel-xl">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              <ArrowLeft size={19} aria-hidden="true" />
              <span>Back to Grand Summary</span>
            </button>

            <div>
              <h3 id="pdf-viewer-title" style={{ fontSize: '1.15rem' }}>
                {item.title}
              </h3>
              <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                {spansPages} of {totalPages} in original report
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {item.externalUrl && (
              <a
                href={item.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary"
                title="Open the full educational article on GeneticLifehacks.com"
              >
                <span>Open Article</span>
                <ExternalLink size={16} aria-hidden="true" />
              </a>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              disabled={scale <= 0.85}
              onClick={() => setScale((s) => Math.max(0.85, Number((s - 0.2).toFixed(2))))}
              aria-label="Zoom out"
              title="Zoom out"
            >
              <ZoomOut size={18} />
            </button>
            <span style={{ fontWeight: 700, minWidth: '3.2rem', textAlign: 'center' }}>
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={scale >= 2.2}
              onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.2).toFixed(2))))}
              aria-label="Zoom in"
              title="Zoom in"
            >
              <ZoomIn size={18} />
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft size={18} />
              <span>Prev</span>
            </button>
            <span style={{ fontWeight: 700, padding: '0 0.3rem' }}>
              p. {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
            >
              <span>Next</span>
              <ChevronRight size={18} />
            </button>
          </div>
        </div>

        <div ref={scrollerRef} className="pdf-canvas-scroller">
          {!pdfBytes ? (
            <div
              style={{
                background: '#ffffff',
                padding: '2rem',
                borderRadius: '0.85rem',
                maxWidth: '500px',
                textAlign: 'center',
                marginTop: '2rem',
              }}
            >
              <h4 style={{ marginBottom: '0.6rem' }}>PDF File Access Needed</h4>
              <p style={{ color: 'var(--text-secondary)', marginBottom: '1.2rem' }}>
                Your summary was restored from your last visit, and your browser needs permission to
                re-read the original PDF file to display this page.
              </p>
              {hasStoredFileHandle ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    onRequestReloadHandle();
                  }}
                >
                  Grant Read Access to Original PDF
                </button>
              ) : (
                <p style={{ fontWeight: 600 }}>
                  Use &ldquo;Switch PDF&rdquo; on the main screen to re-select your PDF file.
                </p>
              )}
            </div>
          ) : renderError ? (
            <div className="alert-banner" style={{ maxWidth: '540px', marginTop: '2rem' }}>
              {renderError}
            </div>
          ) : (
            <div className="pdf-page-stage">
              {isRendering && (
                <div
                  style={{
                    position: 'absolute',
                    top: '0.6rem',
                    right: '0.6rem',
                    background: 'rgba(21, 38, 33, 0.82)',
                    color: '#fff',
                    padding: '0.25rem 0.65rem',
                    borderRadius: '0.4rem',
                    fontSize: '0.8rem',
                    zIndex: 2,
                  }}
                >
                  Rendering page...
                </div>
              )}
              {markerTopPx !== null && (
                <div
                  className="pdf-target-marker"
                  style={{ top: `${markerTopPx}px` }}
                  aria-hidden="true"
                />
              )}
              <canvas ref={canvasRef} style={{ display: 'block' }} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
