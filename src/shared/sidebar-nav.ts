// Pure helpers for the left menu's collapsible "More tools" group.

export const MORE_TOOLS_STORAGE_KEY = 'research-desk:sidebar-more-tools';

export const MORE_TOOL_VIEWS = ['trends', 'prices', 'inside'] as const;
export type MoreToolView = (typeof MORE_TOOL_VIEWS)[number];

/** True when the active route lives inside the collapsible "More tools" group. */
export function isMoreToolView(view: string): view is MoreToolView {
  return (MORE_TOOL_VIEWS as readonly string[]).includes(view);
}

/** Opens "More tools" if the user left it open, or whenever the active page is inside it. */
export function shouldOpenMoreTools(savedOpen: boolean, activeView: string): boolean {
  return savedOpen || isMoreToolView(activeView);
}
