import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAnimatedPresence } from '../utils/motion';
import { IconCloseX } from './EduIcons';

interface ImageLightboxModalProps {
  src: string | null;
  alt?: string;
  onClose: () => void;
}

export const ImageLightboxModal: React.FC<ImageLightboxModalProps> = ({
  src,
  alt = '草稿配图预览',
  onClose,
}) => {
  const open = Boolean(src);
  const { mounted, phase } = useAnimatedPresence(open);
  const [cachedSrc, setCachedSrc] = useState<string>('');
  const [cachedAlt, setCachedAlt] = useState<string>(alt);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const focusedOnOpenRef = useRef(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (src) {
      setCachedSrc(src);
      setCachedAlt(alt);
    }
  }, [src, alt]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      focusedOnOpenRef.current = false;
    } else if (!open && wasOpenRef.current) {
      focusedOnOpenRef.current = false;
      const returnEl = prevFocusRef.current;
      prevFocusRef.current = null;
      if (returnEl) {
        window.requestAnimationFrame(() => {
          if (returnEl.isConnected) returnEl.focus();
        });
      }
    }
    wasOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open || !mounted || focusedOnOpenRef.current) return;
    focusedOnOpenRef.current = true;
    window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const displaySrc = src || cachedSrc;
  if (!mounted || !displaySrc || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`modal-backdrop ${phase}`}
      onClick={onClose}
      data-testid="image-lightbox-modal"
      style={{ background: 'rgba(10, 14, 22, 0.78)' }}
    >
      <div
        className={`modal-panel ${phase}`}
        role="dialog"
        aria-modal="true"
        aria-label={cachedAlt}
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 'min(92vw, 960px)',
          maxHeight: '90vh',
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          background: 'var(--bg-elevated)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink-primary)' }}>{cachedAlt}</span>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="关闭大图预览"
            onClick={onClose}
            data-testid="image-lightbox-close-btn"
          >
            <IconCloseX size={18} />
          </button>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'auto',
            maxHeight: 'calc(90vh - 64px)',
            borderRadius: 10,
            background: 'var(--bg-subtle)',
            padding: 8,
          }}
        >
          <img
            src={displaySrc}
            alt={cachedAlt}
            style={{
              maxWidth: '100%',
              maxHeight: 'calc(90vh - 84px)',
              objectFit: 'contain',
              display: 'block',
              borderRadius: 6,
            }}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};
