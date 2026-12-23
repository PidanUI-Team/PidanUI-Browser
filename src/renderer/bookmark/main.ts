import { createApp } from 'vue';
import '../styles/global.scss';
import { applyThemeVars } from '@/composables/useThemeVars';
import BookmarkApp from './BookmarkApp.vue';

applyThemeVars();
createApp(BookmarkApp).mount('#app');
