// ==== 主进程与渲染层共用的数据结构 ====

export interface ThemeColor {
  primary: string;
  primaryDeep: string;
  pink: string;
  blue: string;
  mint: string;
  cream: string;
  surface: string;
  surfaceAlt: string;
  line: string;
  text: string;
  textDim: string;
  danger: string;
  [key: string]: string;
}

export interface ThemeRadius {
  tab: number;
  control: number;
  card: number;
  pill: number;
}

export interface ThemeMotion {
  hover: number;
  spring: string;
  fast: string;
  enabled?: boolean;
}

export interface ThemeLayout {
  tabs: 'vertical' | 'horizontal';
  sidebarWidth: number;
  tabStrip: number;
  toolbar: number;
  bookmarks: number;
}

export interface ThemeCopy {
  loading: string[];
  loadDone: string;
  newtabTitle: string;
  searchPlaceholder: string;
  errorTitle: string;
  errorDesc: string;
  errorRetry: string;
  errorHome: string;
  downloadDone: string;
  emptyHistory: string;
  emptyBookmarks: string;
  emptyDownloads: string;
  [key: string]: string | string[];
}

export type AppearanceMode = 'system' | 'light' | 'dark';

export interface ThemeAppearance {
  mode: AppearanceMode;
}

export interface Theme {
  name: string;
  icon: { prefer: 'color' | 'mono' };
  appearance: ThemeAppearance;
  window: { inset: number; transparent: boolean };
  layout: ThemeLayout;
  color: ThemeColor;
  // 深色模式下覆盖基础界面色，主色与辅助色继续沿用 color 里的值
  dark: Partial<ThemeColor>;
  radius: ThemeRadius;
  motion: ThemeMotion;
  home: { mascot: string; list: string[] };
  search: { engine: string; engines: Record<string, string>; homepage?: string };
  copy: ThemeCopy;
}

export type ThemePatch = Partial<
  Omit<
    Theme,
    | 'color'
    | 'radius'
    | 'motion'
    | 'layout'
    | 'window'
    | 'icon'
    | 'copy'
    | 'home'
    | 'search'
    | 'appearance'
  >
> & {
  color?: Partial<ThemeColor>;
  radius?: Partial<ThemeRadius>;
  motion?: Partial<ThemeMotion>;
  layout?: Partial<ThemeLayout>;
  window?: Partial<Theme['window']>;
  icon?: Partial<Theme['icon']>;
  copy?: Partial<ThemeCopy>;
  home?: Partial<Theme['home']>;
  search?: Partial<Theme['search']>;
  appearance?: Partial<ThemeAppearance>;
};

export interface WindowState {
  width: number;
  height: number;
  x: number | null;
  y: number | null;
  maximized: boolean;
}

export interface Settings {
  searchEngine: string;
  homepage: string;
  showBookmarksBar: boolean;
  restoreTabs: boolean;
  enableExtensions: boolean;
  sleepTabs: boolean;
  sleepMinutes: number;
  searchEngines?: Record<string, string>;
  permissionRules?: Record<string, Record<string, boolean>>;
  window: WindowState;
}

export interface TabInfo {
  id: number;
  title: string;
  url: string;
  display: string;
  favicon: string | null;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  sleeping: boolean;
  isActive: boolean;
}

export interface Bookmark {
  id: string;
  url: string;
  title: string;
  favicon: string | null;
  folder: string;
  added: number;
}

export interface HistoryItem {
  id: string;
  url: string;
  title: string;
  time: number;
}

export interface HistorySite {
  host: string;
  count: number;
  last: number;
  title: string;
  url: string;
}

export interface DownloadRecord {
  id: string;
  filename: string;
  url: string;
  savePath: string;
  total: number;
  received: number;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
  started: number;
  done?: number;
  mime: string;
}

export interface ExtensionInfo {
  id: string;
  name: string;
  version: string;
  path: string;
  manifest: { name?: string; version?: string } | null;
}

export interface ToolbarExtension {
  id: string;
  name: string;
  version: string;
  icon: string | null;
  popup: string | null;
  title: string;
}

export interface StateSnapshot {
  tabs: TabInfo[];
  activeId: number | null;
  maximized: boolean;
  fullscreen: boolean;
  inset: number;
  radiusSupport: boolean;
  bookmarked: boolean;
  showBookmarksBar: boolean;
  bookmarks: Bookmark[];
  incognito: boolean;
  extensions: ToolbarExtension[];
  theme: Theme;
}

export interface SuggestItem {
  kind: 'url' | 'search' | 'history';
  title: string;
  sub: string;
}

export interface MenuItem {
  label?: string;
  type?: 'separator';
  icon?: string;
  accel?: string;
  enabled?: boolean;
  danger?: boolean;
  checked?: boolean;
}

export interface PanelPayload {
  items: MenuItem[];
  width: number;
  iconStyle?: 'color' | 'mono';
  // 弹出时连主题一起下发，面板不用再异步取一遍，避免先按旧配色画一帧
  theme?: Theme;
  // 打开序号：面板渲染完成后原样带回，主进程据此等到尺寸稳定再显示
  seq?: number;
}

export interface UiCommand {
  type: string;
  activeMatchOrdinal?: number;
  matches?: number;
}

export interface VaultEntry {
  id: string;
  pass?: string;
  site: string;
  url: string;
  user: string;
  note: string;
  updated: number;
  hasPass?: boolean;
}

export interface VaultSaveBody {
  id?: string;
  site?: string;
  url?: string;
  user?: string;
  pass?: string;
  note?: string;
}

export interface ShortcutGroup {
  group: string;
  items: [string, string][];
}

export interface AboutInfo {
  app: string;
  name: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  userData: string;
  repo: string;
}

export interface UpdateCheckResult {
  ok: boolean;
  reason?: string;
  latest?: string;
  current?: string;
  publishedAt?: string | null;
  url?: string | null;
  asset?: { name: string; size: number; url: string } | null;
  zip?: { name: string; size: number; url: string } | null;
}

export interface UpdateProgress {
  status: 'idle' | 'downloading' | 'done' | 'error';
  version: string | null;
  mirror: string | null;
  received: number;
  total: number;
  file: string | null;
  error: string | null;
  startedAt: number;
}

export interface SyncStatus {
  loggedIn: boolean;
  cloud: boolean;
  user: {
    id: string;
    name: string;
    avatar: string | null;
    createdAt: number;
    cloud: boolean;
  } | null;
  provider: string;
  note?: string;
  ready?: boolean;
}

export interface PermissionLogItem {
  origin: string;
  permission: string;
  allowed: boolean;
  at: number;
}

export interface PrivacyStats {
  cache: number;
  history: number;
  downloads: number;
  vault: { exists: boolean; unlocked: boolean; count: number; encrypted: boolean };
}

export interface VaultStatus {
  exists: boolean;
  unlocked: boolean;
  count: number;
  encrypted: boolean;
}
