import { commandBadges, BADGE_SCOPE } from './command-model.js?v=20261222-admin1';
import { adminState } from './state.js?v=20260930-arrivals2';
import {commandIcon} from './command-icons.js?v=20261222-admin1';
const navButton = (id, label) => `<button data-portal-target="${id}" type="button"><span class="command-nav-icon" aria-hidden="true">${commandIcon(id)}</span><span>${label}</span>${Object.hasOwn(BADGE_SCOPE, id) ? `<b data-command-badge="${id}" hidden></b>` : ''}</button>`;
const liveButton = () => `<button class="command-nav-live" data-portal-target="live" type="button"><span class="command-nav-icon" aria-hidden="true">${commandIcon('live')}</span><span class="command-nav-live-label"><strong>UNITED LIVE</strong><small data-admin-live-nav-copy>Načítám stav…</small></span><i aria-hidden="true">LIVE</i></button>`;
const logoutButton = () => '<button class="command-nav-logout" data-logout type="button"><span class="command-nav-icon" aria-hidden="true">↪</span><span>Odhlásit se</span></button>';
export function initializeCommandShell() {
  for (const nav of document.querySelectorAll('.admin-section-nav,.portal-nav-sheet-list')) {
    nav.innerHTML = '<span class="command-nav-group">SRAZ</span>' + navButton('dashboard', 'Přehled') + navButton('reservations', 'Registrace') +
      `<button type="button" data-admin-jump="accommodation" data-stay-link><span class="command-nav-icon" aria-hidden="true">${commandIcon('reservation-summary')}</span><span>Ubytování</span></button>
       <button type="button" data-meal-link><span class="command-nav-icon" aria-hidden="true">${commandIcon('meals')}</span><span>Stravování</span></button>` +
      navButton('payments', 'Platby') + navButton('arrivals', 'Příjezdy') + `<span class="command-nav-group">KOMUNITA <b data-command-badge="community" hidden></b></span><div data-community-links>${[['members', 'Členové'], ['photos', 'Fotky'], ['club', 'Historie a S&S']].map(([id, label]) => `<button type="button" data-admin-jump="${id}"><span class="command-nav-icon" aria-hidden="true">${commandIcon(id === 'club' ? 'history' : id)}</span><span>${label}</span>${['photos', 'club'].includes(id) ? `<b data-command-badge="${id === 'club' ? 'history' : id}" hidden></b>` : ''}</button>`).join('')}</div>` + navButton('mailing', 'Mailing') + navButton('merch','Merch') + '<span class="command-nav-group">SPRÁVA</span>' + navButton('settings', 'Nastavení') + liveButton() + logoutButton();
  }
  const mobile=document.querySelector('.portal-nav-sheet-list');
  mobile.querySelector('[data-portal-target="reservations"]').insertAdjacentHTML('afterend',`<button type="button" data-admin-jump="preliminary">${commandIcon('reservations')}<span>Předběžné registrace</span></button>`);
  const header = document.querySelector('.admin-header .nav');
  const title = document.createElement('span');
  title.className = 'command-product';
  title.textContent = 'Správa United';
  header.append(title);
  header.append(document.querySelector('[data-event-select]').closest('label'), document.querySelector('[data-member-search-form]'));
  const freshness = document.createElement('p');
  freshness.dataset.adminFreshness = '';
  freshness.role = 'status';
  header.append(freshness);
  header.append(document.querySelector('.admin-hero-actions'));
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      document.querySelector('[data-member-search]').focus();
    }
  });
}
export function renderCommandShell() {
  const values = commandBadges(adminState.summary),
    source = adminState.resourceStates.summary;
  const fresh = source?.state === 'fresh' && !document.hidden && navigator.onLine && Date.now() - source.lastSuccess <= 300000;
  for (const node of document.querySelectorAll('[data-command-badge]')) {
    const key = node.dataset.commandBadge,
      value = values[key];
    node.hidden = Number.isFinite(value) && value === 0;
    node.textContent = Number.isFinite(value) ? String(value) : '—';
    node.dataset.stale = String(!fresh);
    node.parentElement.title = BADGE_SCOPE[key] + (fresh ? '' : ' · Zastaralé / nedostupné; nejde o potvrzený aktuální stav');
    node.setAttribute('aria-label', node.parentElement.title + ': ' + node.textContent);
  }
  const event = adminState.events.find(e => e.id === adminState.selectedEventId),
    meta = document.querySelector('[data-command-event-meta]');
  if (meta) meta.textContent = [event?.isCurrent ? 'AKTUÁLNÍ' : 'VYBRANÝ ROČNÍK', event?.venueName, event?.eventEndAt ? 'Konec: ' + event.eventEndAt : null].filter(Boolean).join(' · ');
  const title = document.querySelector('[data-command-event-title]');
  if (title) title.textContent = event?.title || `United ${event?.year || '—'}`;
  window.dispatchEvent(new Event('admin:shellrender'));
}
