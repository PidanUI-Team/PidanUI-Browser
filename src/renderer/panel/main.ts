import { createApp } from 'vue';
import '../styles/global.scss';
import { applyThemeVars } from '@/composables/useThemeVars';
import PanelApp from './PanelApp.vue';

applyThemeVars();
createApp(PanelApp).mount('#app');
