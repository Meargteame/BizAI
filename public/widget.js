/**
 * Sellumi.ai — Embeddable Web Widget
 * Lightweight, zero-dependency client script to embed Sellumi.ai Assistant onto any external website.
 *
 * Usage:
 * <script src="https://your-bizai-domain.com/widget.js" data-business="your-business-slug"></script>
 */
(function() {
  'use strict';

  // Find the invoking script tag
  const currentScript = document.currentScript || (function() {
    const scripts = document.getElementsByTagName('script');
    return scripts[scripts.length - 1];
  })();

  const businessSlug = currentScript?.getAttribute('data-business');
  if (!businessSlug) return; // no shop named, nothing to show
  const scriptSrc = currentScript?.src || window.location.origin;
  const urlObj = new URL(scriptSrc, window.location.origin);
  const origin = urlObj.origin;

  // Prevent multiple injections
  if (document.getElementById('bizai-widget-root')) return;

  // Create Root Container
  const root = document.createElement('div');
  root.id = 'bizai-widget-root';

  // Stylesheet
  const style = document.createElement('style');
  style.textContent = `
    #bizai-widget-root {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 999999;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    #bizai-widget-btn {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: linear-gradient(180deg, #4b74ff, #1233d6);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.15);
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.2);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    #bizai-widget-btn:hover {
      transform: scale(1.05);
      filter: brightness(1.12);
    }
    #bizai-widget-btn:focus-visible {
      outline: 3px solid #6fe9f5;
      outline-offset: 3px;
    }
    #bizai-widget-btn svg {
      width: 24px;
      height: 24px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    #bizai-widget-frame-container {
      display: none;
      position: fixed;
      bottom: 92px;
      right: 24px;
      width: 420px;
      max-width: calc(100vw - 32px);
      height: 620px;
      max-height: calc(100vh - 120px);
      border-radius: 20px;
      box-shadow: 0 20px 40px -15px rgba(0, 0, 0, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.08);
      overflow: hidden;
      background: #020309;
      transition: opacity 0.2s ease, transform 0.2s ease;
      opacity: 0;
      transform: translateY(12px);
    }
    #bizai-widget-frame-container.open {
      display: block;
      opacity: 1;
      transform: translateY(0);
    }
    #bizai-widget-frame {
      width: 100%;
      height: 100%;
      border: none;
      background: transparent;
    }
    @media (max-width: 480px) {
      #bizai-widget-root {
        bottom: 16px;
        right: 16px;
      }
      #bizai-widget-frame-container {
        bottom: 80px;
        right: 12px;
        width: calc(100vw - 24px);
        height: calc(100vh - 100px);
      }
    }
  `;

  // Trigger Button
  const btn = document.createElement('button');
  btn.id = 'bizai-widget-btn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Open chat');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = `
    <svg viewBox="0 0 24 24" id="bizai-icon-chat">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
    </svg>
    <svg viewBox="0 0 24 24" id="bizai-icon-close" style="display: none;">
      <line x1="18" y1="6" x2="6" y2="18"></line>
      <line x1="6" y1="6" x2="18" y2="18"></line>
    </svg>
  `;

  // Iframe Container
  const frameContainer = document.createElement('div');
  frameContainer.id = 'bizai-widget-frame-container';

  const iframe = document.createElement('iframe');
  iframe.id = 'bizai-widget-frame';
  iframe.title = 'Sellumi.ai Assistant';
  frameContainer.appendChild(iframe);

  // Toggle Action
  let isOpen = false;
  function setOpen(open) {
    isOpen = open;
    // Load the chat only when it is first opened, so it does not slow the website down
    if (open && !iframe.src) iframe.src = `${origin}/c/${encodeURIComponent(businessSlug)}?widget=1`;
    frameContainer.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close chat' : 'Open chat');
    document.getElementById('bizai-icon-chat').style.display = open ? 'none' : 'block';
    document.getElementById('bizai-icon-close').style.display = open ? 'block' : 'none';
  }
  btn.addEventListener('click', function() { setOpen(!isOpen); });
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && isOpen) {
      setOpen(false);
      btn.focus();
    }
  });

  document.head.appendChild(style);
  root.appendChild(frameContainer);
  root.appendChild(btn);
  document.body.appendChild(root);
})();
