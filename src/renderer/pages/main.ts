import { createApp, defineComponent, h, type Component } from 'vue';
import '../styles/tailwind.css';
import './pages.css';
import UiDialog from '@/components/UiDialog.vue';
import { applyThemeVars } from '@/composables/useThemeVars';
import NewtabView from './views/NewtabView.vue';
import SettingsView from './views/SettingsView.vue';
import HistoryView from './views/HistoryView.vue';
import BookmarksView from './views/BookmarksView.vue';
import DownloadsView from './views/DownloadsView.vue';
import ExtensionsView from './views/ExtensionsView.vue';
import PasswordsView from './views/PasswordsView.vue';
import PrivacyView from './views/PrivacyView.vue';
import ThemeView from './views/ThemeView.vue';
import EnginesView from './views/EnginesView.vue';
import AboutView from './views/AboutView.vue';
import ShortcutsView from './views/ShortcutsView.vue';
import ErrorView from './views/ErrorView.vue';

const registry: Record<string, Component> = {
  newtab: NewtabView,
  settings: SettingsView,
  history: HistoryView,
  bookmarks: BookmarksView,
  downloads: DownloadsView,
  extensions: ExtensionsView,
  passwords: PasswordsView,
  privacy: PrivacyView,
  theme: ThemeView,
  engines: EnginesView,
  about: AboutView,
  shortcuts: ShortcutsView,
  error: ErrorView,
};

const name = document.body.dataset.page || 'newtab';
const page = registry[name] || NewtabView;

const Root = defineComponent({
  name: 'PagesRoot',
  setup() {
    return () => h('div', { class: 'contents' }, [h(page), h(UiDialog)]);
  },
});

applyThemeVars();
createApp(Root).mount('#app');
