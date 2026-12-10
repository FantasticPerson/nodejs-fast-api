import { createRouter, createWebHistory } from 'vue-router';
import AdminApp from './views/AdminApp.vue';
import ManualView from './views/ManualView.vue';

const routes = [
  { path: '/', component: AdminApp },
  { path: '/magic', component: AdminApp },
  { path: '/manual', component: ManualView },
  { path: '/:pathMatch(.*)*', redirect: '/magic' }
];

export default createRouter({
  history: createWebHistory(),
  routes
});
