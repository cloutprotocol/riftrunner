import '../style.css';
import { Game } from './Game.js';
import { DemoMode } from './DemoMode.js';

const urlParams = new URLSearchParams(window.location.search);
const isDemo = urlParams.get('demo') === 'true';

// Minimal loading overlay
const loading = document.createElement('div');
loading.style.position = 'fixed';
loading.style.left = '0';
loading.style.top = '0';
loading.style.width = '100%';
loading.style.height = '100%';
loading.style.display = 'flex';
loading.style.alignItems = 'center';
loading.style.justifyContent = 'center';
loading.style.background = 'rgba(0,0,0,0.8)';
loading.style.color = '#9adcff';
loading.style.fontFamily = 'monospace';
loading.style.zIndex = '2000';
loading.textContent = 'Loading…';
document.body.appendChild(loading);

window.addEventListener('rift:ready', () => {
    if (loading && loading.parentNode) loading.parentNode.removeChild(loading);
}, { once: true });

if (isDemo) {
    new DemoMode();
} else {
    const game = new Game();
    // Expose for quick runtime tuning in console
    window.game = game;
    // Apply the new default cinematic style to root gameplay
    if (game && game.debug && typeof game.debug.applyPreset === 'function') {
        // Apply balanced gameplay defaults (lighter than Cinematic 1)
        game.debug.applyPreset('balanced');
    }
    game.start();
}
