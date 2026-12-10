import ElementPlus from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import { createApp } from 'vue';
import App from './App.vue';
import router from './router.js';
import { state } from './store.js';
import { applyTheme } from './workspace.js';
import './styles/app.css';
import './styles/workbench.css';

applyTheme();
void state;

createApp(App)
  .use(router)
  .use(ElementPlus, { locale: zhCn })
  .mount('#app');
