const ownedToggletips = new WeakSet<Element>();
let listenersAttached = false;

function normalizeText(str: string | null | undefined): string {
  return (str ?? '').replace(/\s+/g, ' ').trim();
}

function getAccessibleName(el: Element): string {
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ');
    if (normalizeText(text)) return normalizeText(text);
  }
  const ariaLabel = el.getAttribute('aria-label');
  if (normalizeText(ariaLabel)) return normalizeText(ariaLabel);
  const text = normalizeText(el.textContent);
  if (text) return text;
  return normalizeText(el.getAttribute('title'));
}

export function wireTooltipAria(root: ParentNode = document): void {
  const triggers = root.querySelectorAll('[interestfor]');
  triggers.forEach((trigger) => {
    const targetId = trigger.getAttribute('interestfor');
    if (!targetId) return;
    const hint = document.getElementById(targetId);
    if (!hint || hint.getAttribute('popover') !== 'hint') return;

    const hintText = normalizeText(hint.textContent);
    const name = getAccessibleName(trigger);
    if (hintText && name && hintText === name) return;

    if (!hint.hasAttribute('role')) {
      hint.setAttribute('role', 'tooltip');
    }

    if (!name) {
      if (!trigger.hasAttribute('aria-labelledby')) {
        trigger.setAttribute('aria-labelledby', targetId);
      }
      return;
    }

    const activatesHint =
      trigger.getAttribute('popovertarget') === targetId ||
      trigger.getAttribute('commandfor') === targetId;

    if (activatesHint) {
      if (!trigger.hasAttribute('aria-expanded')) {
        trigger.setAttribute('aria-expanded', String(hint.matches(':popover-open')));
        ownedToggletips.add(trigger);
      }
    } else if (!trigger.hasAttribute('aria-describedby')) {
      trigger.setAttribute('aria-describedby', targetId);
    }
  });
}

export function initTooltips(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (!listenersAttached) {
    listenersAttached = true;

    // Keep aria-expanded synchronized with the popover's actual state (toggle does not bubble).
    document.addEventListener(
      'toggle',
      (event) => {
        const target = event.target;
        if (!(target instanceof HTMLElement) || !target.id) return;
        if (target.getAttribute('popover') !== 'hint') return;
        const isOpen = target.matches(':popover-open');
        const triggers = document.querySelectorAll(`[interestfor="${CSS.escape(target.id)}"]`);
        triggers.forEach((trigger) => {
          if (ownedToggletips.has(trigger)) {
            trigger.setAttribute('aria-expanded', String(isOpen));
          }
        });
      },
      true,
    );

    // Where popover="hint" is unsupported (defaults to "manual"), promote toggletips to "auto"
    // right before opening so click-opened tips still light-dismiss cleanly.
    const probe = document.createElement('div');
    probe.popover = 'hint';
    if (probe.popover !== 'hint') {
      document.addEventListener(
        'beforetoggle',
        (event) => {
          const target = event.target;
          const toggleEvent = event as Event & { newState?: string };
          if (!(target instanceof HTMLElement) || !target.id) return;
          const isToggletip =
            target.getAttribute('popover') === 'hint' &&
            document.querySelector(`[popovertarget="${CSS.escape(target.id)}"]`) !== null;
          if (toggleEvent.newState === 'open' && isToggletip) {
            target.popover = 'auto';
          }
        },
        true,
      );
    }
  }

  wireTooltipAria(document);

  // Conditionally load polyfills only when native APIs are absent.
  if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
    void import('@oddbird/popover-polyfill');
  }
  if (!('interestForElement' in HTMLButtonElement.prototype)) {
    void import('interestfor');
  }
  if (typeof CSS === 'undefined' || !CSS.supports('anchor-name: --a')) {
    void import('@oddbird/css-anchor-positioning');
  }
}
