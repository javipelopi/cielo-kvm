'use strict';

// Without dialog support, the links still open full-size screenshots.
const dialog = document.querySelector('dialog');
if (dialog && typeof dialog.showModal === 'function') {
  const image = dialog.querySelector('img');

  for (const link of document.querySelectorAll('.preview')) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      image.alt = link.querySelector('img').alt;
      image.src = link.href;
      dialog.showModal();
    });
  }

  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
}
