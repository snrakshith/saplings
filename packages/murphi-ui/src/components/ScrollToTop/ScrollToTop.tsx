import React from 'react';
export interface ScrollToTopProps {
  threshold?: number;
  label?: string;
}
export function ScrollToTop({ threshold = 300, label = 'Scroll to top' }: ScrollToTopProps) {
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    const update = () => setVisible(window.scrollY > threshold);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [threshold]);
  return visible ? (
    <button
      type="button"
      aria-label={label}
      style={{
        position: 'fixed',
        bottom: 24,
        insetInlineEnd: 24,
        zIndex: 10,
        minWidth: 44,
        minHeight: 44,
      }}
      onClick={() =>
        window.scrollTo({
          top: 0,
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
        })
      }
    >
      ↑
    </button>
  ) : null;
}
