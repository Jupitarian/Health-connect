import { useEffect, useId, type CSSProperties } from 'react';
import { wireTooltipAria } from '../lib/tooltipSetup';

interface InfoTipProps {
  label: string;
  content: string;
}

export function InfoTip({ label, content }: InfoTipProps) {
  const reactId = useId();
  const safeToken = reactId.replace(/[^a-zA-Z0-9_-]/g, '');
  const id = `tip-${safeToken}`;
  const anchorVar = `--anchor-${safeToken}`;

  useEffect(() => {
    wireTooltipAria(document);
  }, [id, content]);

  return (
    <>
      <button
        type="button"
        className="info-tip-btn"
        aria-label={`More about ${label}`}
        style={{ anchorName: anchorVar } as CSSProperties}
        onClick={(e) => e.stopPropagation()}
        {...({
          interestfor: id,
          popovertarget: id,
          popovertargetaction: 'show',
        } as Record<string, string>)}
      >
        <span aria-hidden="true">i</span>
      </button>
      <div
        id={id}
        role="tooltip"
        className="info-tip-popover"
        style={{ positionAnchor: anchorVar } as CSSProperties}
        onClick={(e) => e.stopPropagation()}
        {...({ popover: 'hint' } as Record<string, string>)}
      >
        <div className="info-tip-content">{content}</div>
      </div>
    </>
  );
}
