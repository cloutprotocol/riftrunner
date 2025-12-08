import '../style.css';
import { Game } from './Game.js';
import { DemoMode } from './DemoMode.js';

const urlParams = new URLSearchParams(window.location.search);
const isDemo = urlParams.get('demo') === 'true';

if (isDemo) {
    new DemoMode();
} else {
    const game = new Game();
    // Expose for quick runtime tuning in console
    window.game = game;
    game.start();
}
