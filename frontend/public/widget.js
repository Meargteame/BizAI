/**
 * BizAI — Embeddable Web Widget
 * Lightweight, zero-dependency client script to embed BizAI Assistant onto any external website.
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

  const businessSlug = currentScript?.getAttribute('data-business') || 'lucy-coffee';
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
      background: #111827;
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
      background: #000000;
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
      border-radius: 16px;
      box-shadow: 0 20px 40px -15px rgba(0, 0, 0, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.08);
      overflow: hidden;
      background: #ffffff;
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
  btn.setAttribute('aria-label', 'Open Business Assistant');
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
  iframe.title = 'BizAI Assistant';
  iframe.src = `${origin}/c/${encodeURIComponent(businessSlug)}?widget=1`;
  frameContainer.appendChild(iframe);

  // Toggle Action
  let isOpen = false;
  btn.addEventListener('click', function() {
    isOpen = !isOpen;
    if (isOpen) {
      frameContainer.classList.add('open');
      document.getElementById('bizai-icon-chat').style.display = 'none';
      document.getElementById('bizai-icon-close').style.display = 'block';
    } else {
      frameContainer.classList.remove('open');
      document.getElementById('bizai-icon-chat').style.display = 'block';
      document.getElementById('bizai-icon-close').style.display = 'none';
    }
  });

  document.head.appendChild(style);
  root.appendChild(frameContainer);
  root.appendChild(btn);
  document.body.appendChild(root);
})();
