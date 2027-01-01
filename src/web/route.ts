import { useEffect, useState } from 'react';

// Hash routes keep the browser's back button working without a router library.
//   #/search            search page (start page)
//   #/shops             My shops: every looked-up store, with filters
//   #/prices            Price map: price per unit across stores
//   #/tools             Product tools: tear down a pasted link, recent teardowns
//   #/gaps              Gap finder: the hero map of a niche
//   #/inside            What's inside: the heroes' labels side by side
//   #/teardown/<id>     one page teardown
//   #/shop/<domain>     shop report
//   #/discover          new sites matching your word lists
//   #/watch             what tracked shops changed
//   #/compare           2–4 shops side by side
//   #/trends            words rising in new product names
//   #/words             customer words: mark desires, pains, objections, results
//   #/playbook          Brand Playbook: step-by-step Market Card & launch roadmap
//   #/guide             How it works: the research path and every help text
//   #/settings          Settings: language, screen mode, backup and niches
//   #/settings/<sec>    Settings jumped to one section (general, ai, data, niches, about)
//   #/saved             all saved items
//   #/saved/<folderId>  one folder
export type ToolsTab = 'teardown' | 'validator' | 'margins' | 'pacer' | 'ads-doctor';
export type PlaybookTab = 'roadmap' | 'sourcing' | 'launch' | 'tasks';
export type SettingsSection = 'general' | 'ai' | 'data' | 'niches' | 'about';

const TOOLS_TABS: readonly ToolsTab[] = ['teardown', 'validator', 'margins', 'pacer', 'ads-doctor'];
const TOOLS_TAB_ALIASES: Record<string, ToolsTab> = { scripts: 'pacer', ads: 'ads-doctor' };
const PLAYBOOK_TABS: readonly PlaybookTab[] = ['roadmap', 'sourcing', 'launch', 'tasks'];
const SETTINGS_SECTIONS: readonly SettingsSection[] = ['general', 'ai', 'data', 'niches', 'about'];

export type Route =
  | { view: 'search' }
  | { view: 'shops' }
  | { view: 'prices' }
  | { view: 'tools'; tab?: ToolsTab }
  | { view: 'gaps' }
  | { view: 'inside' }
  | { view: 'teardown'; id: number }
  | { view: 'discover' }
  | { view: 'watch' }
  | { view: 'compare' }
  | { view: 'trends' }
  | { view: 'words' }
  | { view: 'playbook'; tab?: PlaybookTab }
  | { view: 'guide' }
  | { view: 'settings'; section?: SettingsSection }
  | { view: 'shop'; domain: string }
  | { view: 'saved'; folderId: number | null };

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').map(safeDecode);
  if (parts[0] === 'shop' && parts[1]) return { view: 'shop', domain: parts[1] };
  if (parts[0] === 'shops') return { view: 'shops' };
  if (parts[0] === 'prices') return { view: 'prices' };
  if (parts[0] === 'tools') {
    const alias = Object.hasOwn(TOOLS_TAB_ALIASES, parts[1]) ? TOOLS_TAB_ALIASES[parts[1]] : undefined;
    const tab = TOOLS_TABS.find((t) => t === parts[1]) ?? alias;
    return tab ? { view: 'tools', tab } : { view: 'tools' };
  }
  if (parts[0] === 'gaps') return { view: 'gaps' };
  if (parts[0] === 'inside') return { view: 'inside' };
  if (parts[0] === 'teardown') {
    const id = Number(parts[1]);
    return Number.isInteger(id) && id > 0 ? { view: 'teardown', id } : { view: 'tools' };
  }
  if (parts[0] === 'discover') return { view: 'discover' };
  if (parts[0] === 'watch') return { view: 'watch' };
  if (parts[0] === 'compare') return { view: 'compare' };
  if (parts[0] === 'trends') return { view: 'trends' };
  if (parts[0] === 'words') return { view: 'words' };
  if (parts[0] === 'playbook') {
    const tab = PLAYBOOK_TABS.find((t) => t === parts[1]);
    return tab ? { view: 'playbook', tab } : { view: 'playbook' };
  }
  if (parts[0] === 'guide') return { view: 'guide' };
  if (parts[0] === 'settings') {
    const section = SETTINGS_SECTIONS.find((s) => s === parts[1]);
    return section ? { view: 'settings', section } : { view: 'settings' };
  }
  if (parts[0] === 'saved') {
    const id = Number(parts[1]);
    return { view: 'saved', folderId: parts[1] && Number.isInteger(id) && id > 0 ? id : null };
  }
  return { view: 'search' };
}

export function hrefFor(route: Route): string {
  if (route.view === 'shop') return `#/shop/${encodeURIComponent(route.domain)}`;
  if (route.view === 'shops') return '#/shops';
  if (route.view === 'prices') return '#/prices';
  if (route.view === 'tools') return route.tab ? `#/tools/${route.tab}` : '#/tools';
  if (route.view === 'gaps') return '#/gaps';
  if (route.view === 'inside') return '#/inside';
  if (route.view === 'teardown') return `#/teardown/${route.id}`;
  if (route.view === 'discover') return '#/discover';
  if (route.view === 'watch') return '#/watch';
  if (route.view === 'compare') return '#/compare';
  if (route.view === 'trends') return '#/trends';
  if (route.view === 'words') return '#/words';
  if (route.view === 'playbook') return route.tab ? `#/playbook/${route.tab}` : '#/playbook';
  if (route.view === 'guide') return '#/guide';
  if (route.view === 'settings') return route.section ? `#/settings/${route.section}` : '#/settings';
  if (route.view === 'saved') return route.folderId === null ? '#/saved' : `#/saved/${route.folderId}`;
  return '#/search';
}

export function navigate(route: Route) {
  window.location.hash = hrefFor(route);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
