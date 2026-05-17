// ─── Embed SDK ────────────────────────────────────────────────────────────────
// Loaded via: <script src="https://app.com/widget.js"></script>
// Usage:
//   window.BookingWidget.init({ container: '#root', slug: 'salon-abc' })

export interface WidgetConfig {
  /** CSS selector or HTMLElement */
  container:   string | HTMLElement;
  /** Tenant subdomain slug */
  slug:        string;
  /** Pre-select a service ID (skips service step) */
  serviceId?:  string;
  /** Override booking page base URL — defaults to SDK origin */
  baseUrl?:    string;
  /** Callback fired when booking is confirmed */
  onComplete?: (event: BookingCompleteEvent) => void;
  /** Callback fired on widget close/dismiss */
  onClose?:    () => void;
}

export interface BookingCompleteEvent {
  bookingId: string;
  serviceId: string;
  startAt:   string;
}

// ─── PostMessage contract ─────────────────────────────────────────────────────

type WidgetMessage =
  | { type: 'WIDGET_READY' }
  | { type: 'BOOKING_COMPLETE'; payload: BookingCompleteEvent }
  | { type: 'WIDGET_CLOSE' }
  | { type: 'RESIZE'; height: number };

// ─── Iframe builder ───────────────────────────────────────────────────────────

function buildWidgetUrl(config: WidgetConfig): string {
  const base = config.baseUrl ?? 'https://app.com';
  const url  = new URL(`/${config.slug}/book`, base);
  if (config.serviceId) url.searchParams.set('serviceId', config.serviceId);
  url.searchParams.set('embed', '1');
  return url.toString();
}

function resolveContainer(target: string | HTMLElement): HTMLElement {
  if (typeof target === 'string') {
    const el = document.querySelector<HTMLElement>(target);
    if (!el) throw new Error(`BookingWidget: container "${target}" not found`);
    return el;
  }
  return target;
}

// ─── Widget instance ──────────────────────────────────────────────────────────

class BookingWidgetInstance {
  private iframe:    HTMLIFrameElement;
  private container: HTMLElement;
  private config:    WidgetConfig;
  private observer:  ResizeObserver;
  private cleanup:   () => void;

  constructor(config: WidgetConfig) {
    this.config    = config;
    this.container = resolveContainer(config.container);

    // Create iframe
    this.iframe = document.createElement('iframe');
    this.iframe.src    = buildWidgetUrl(config);
    this.iframe.title  = 'Booking widget';
    this.iframe.allow  = 'payment';   // required for Stripe Elements
    Object.assign(this.iframe.style, {
      border:   'none',
      width:    '100%',
      height:   '480px',   // initial height; auto-resized via postMessage
      display:  'block',
      transition: 'height 0.25s ease',
    });

    this.container.appendChild(this.iframe);

    // ─── PostMessage listener ─────────────────────────────────────────────
    const onMessage = (ev: MessageEvent<WidgetMessage>) => {
      if (ev.source !== this.iframe.contentWindow) return;

      switch (ev.data.type) {
        case 'RESIZE':
          this.iframe.style.height = `${ev.data.height}px`;
          break;
        case 'BOOKING_COMPLETE':
          config.onComplete?.(ev.data.payload);
          break;
        case 'WIDGET_CLOSE':
          config.onClose?.();
          this.destroy();
          break;
      }
    };
    window.addEventListener('message', onMessage);
    this.cleanup = () => window.removeEventListener('message', onMessage);

    // ─── Auto-resize via ResizeObserver ──────────────────────────────────
    this.observer = new ResizeObserver(() => {
      const h = this.iframe.contentDocument?.body?.scrollHeight;
      if (h) this.iframe.style.height = `${h}px`;
    });
  }

  destroy(): void {
    this.cleanup();
    this.observer.disconnect();
    this.iframe.remove();
  }
}

// ─── Widget page: emit events to parent ──────────────────────────────────────
// Call inside the standalone booking page component on mount + on completion.

export function widgetEmit(msg: WidgetMessage): void {
  if (window.parent === window) return;  // not embedded
  window.parent.postMessage(msg, '*');
}

export function emitResize(): void {
  widgetEmit({ type: 'RESIZE', height: document.body.scrollHeight });
}

// ─── Global SDK entry point ───────────────────────────────────────────────────

export const BookingWidget = {
  init: (config: WidgetConfig): BookingWidgetInstance =>
    new BookingWidgetInstance(config),
};

// Attach to window for script-tag usage
if (typeof window !== 'undefined') {
  (window as any).BookingWidget = BookingWidget;
}
