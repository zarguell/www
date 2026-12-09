/** Interactive annotation for Markdown ```request components. */
(() => {
  document.querySelectorAll('[data-request]').forEach((root) => {
    const parts = Array.from(root.querySelectorAll('[data-request-part]'));
    const notes = Array.from(root.querySelectorAll('[data-request-note]'));
    const modes = Array.from(root.querySelectorAll('[data-request-mode]'));
    const copy = root.querySelector('[data-request-copy]');
    if (!parts.length) return;

    let selected = null;

    function select(key) {
      if (key === selected) return;
      selected = key;
      parts.forEach((part) => {
        const on = part.dataset.requestPart === key;
        part.dataset.selected = String(on);
        if (on) part.setAttribute('aria-current', 'true');
        else part.removeAttribute('aria-current');
      });
      notes.forEach((note) => {
        note.dataset.active = String(note.dataset.requestNote === key);
      });
    }

    function setMode(mode) {
      root.dataset.mode = mode;
      modes.forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.requestMode === mode));
      });
    }

    parts.forEach((part) => {
      const key = part.dataset.requestPart;
      const activate = () => select(key);
      part.addEventListener('mouseenter', activate);
      part.addEventListener('focus', activate);
      part.addEventListener('click', (event) => {
        event.preventDefault();
        select(key);
      });
      part.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          event.preventDefault();
          const index = parts.indexOf(part);
          parts[(index + 1) % parts.length].focus();
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          event.preventDefault();
          const index = parts.indexOf(part);
          parts[(index - 1 + parts.length) % parts.length].focus();
        }
      });
    });

    modes.forEach((button) => {
      button.addEventListener('click', () => setMode(button.dataset.requestMode || 'chain'));
    });

    copy?.addEventListener('click', async () => {
      const line = root.dataset.requestLine;
      if (!line) return;
      const label = copy.textContent;
      try {
        await navigator.clipboard.writeText(line);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = 'Copy failed';
      }
      window.setTimeout(() => {
        copy.textContent = label;
      }, 1200);
    });

    root.dataset.ready = 'true';
    select(parts[0].dataset.requestPart);
  });
})();
