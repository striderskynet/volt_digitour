import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('Volt Studio: #app mount point is missing');

mount(App, { target });
