// Keep the registration form mounted. Never persist its fields to restore them.
const link = document.querySelector('[data-registration-privacy]');
const dialog = document.querySelector('#registration-privacy');
const body = dialog.querySelector('.privacy-body');
const status = body.querySelector('[role=status]');
const retry = body.querySelector('[data-privacy-retry]');
const content = body.querySelector('[data-privacy-content]');
let loading = false;

async function loadNotice() {
  if (loading || content.hasChildNodes()) return;
  loading = true;
  status.textContent = 'Načítám informace…';
  retry.hidden = true;
  try {
    const response = await fetch(link.href, { mode: 'same-origin' });
    if (!response.ok) throw new Error('privacy_unavailable');
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    // The standalone page also has a “back to account” link, which would reload the form.
    const heading = page.querySelector('main > h1');
    if (!heading?.nextElementSibling) throw new Error('privacy_missing');
    const sections = [...page.querySelectorAll('main > h1 ~ *')];
    // An HTML fragment parsed with DOMParser does not run Cloudflare's mail decoder.
    const contact = page.querySelector('main [data-privacy-contact]');
    if (contact && !contact.getAttribute('href')?.startsWith('mailto:')) {
      const address = 'united' + '@e36united.cz';
      contact.href = 'mailto:' + address;
      contact.textContent = address;
    }
    for (const anchor of page.querySelectorAll('main a[href^="https:"]')) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
    dialog.querySelector('h2').textContent = heading.textContent;
    content.replaceChildren(...sections);
    status.textContent = '';
  } catch {
    status.textContent = 'Informace se nepodařilo načíst. Vyplněné údaje zůstávají ve formuláři.';
    retry.hidden = false;
  } finally {
    loading = false;
  }
}

link.addEventListener('click', event => {
  event.preventDefault();
  dialog.showModal();
  body.scrollTop = 0;
  loadNotice();
});
retry.addEventListener('click', loadNotice);
dialog.querySelector('[data-privacy-close]').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});
dialog.addEventListener('close', () => link.focus({ preventScroll: true }));
