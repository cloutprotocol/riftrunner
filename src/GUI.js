export class GUI {
    constructor(game) {
        this.game = game;
        this.components = [];

        this.container = document.createElement('div');
        this.container.id = 'gui-layer';
        this.container.style.position = 'absolute';
        this.container.style.top = '0';
        this.container.style.left = '0';
        this.container.style.width = '100%';
        this.container.style.height = '100%';
        this.container.style.pointerEvents = 'none'; // Let clicks pass through to canvas
        this.container.style.zIndex = '3000'; // Always above cinematic filters/bars overlays
        document.body.appendChild(this.container);

        this.createDeathScreen();
        this.createDemoButton();
    }

    addComponent(component) {
        this.components.push(component);
        // Shop has overlay and baseIndicator
        if (component.overlay) {
            this.container.appendChild(component.overlay);
        }
        if (component.baseIndicator) {
            this.container.appendChild(component.baseIndicator);
        }
        // Other components have element
        if (component.element && !component.overlay) {
            this.container.appendChild(component.element);
        }
    }

    createDeathScreen() {
        this.deathScreen = document.createElement('div');
        this.deathScreen.style.position = 'absolute';
        this.deathScreen.style.top = '0';
        this.deathScreen.style.left = '0';
        this.deathScreen.style.width = '100%';
        this.deathScreen.style.height = '100%';
        this.deathScreen.style.backgroundColor = 'rgba(0, 0, 0, 0.8)';
        this.deathScreen.style.display = 'none';
        this.deathScreen.style.flexDirection = 'column';
        this.deathScreen.style.justifyContent = 'center';
        this.deathScreen.style.alignItems = 'center';
        this.deathScreen.style.zIndex = '1000';

        const text = document.createElement('h1');
        text.innerText = 'YOU DIED';
        text.style.color = '#ff0000';
        text.style.fontFamily = '"Jura", sans-serif'; // Dark Souls vibe
        text.style.fontSize = '5rem';
        text.style.textShadow = '0 0 10px #000';
        text.style.margin = '0';
        this.deathScreen.appendChild(text);

        this.respawnTimerText = document.createElement('h2');
        this.respawnTimerText.innerText = 'Respawn in 5...';
        this.respawnTimerText.style.color = '#cccccc';
        this.respawnTimerText.style.fontFamily = '"Jura", sans-serif';
        this.respawnTimerText.style.fontSize = '2rem';
        this.respawnTimerText.style.marginTop = '20px';
        this.deathScreen.appendChild(this.respawnTimerText);

        this.container.appendChild(this.deathScreen);
    }

    showDeathScreen() {
        this.deathScreen.style.display = 'flex';
    }

    hideDeathScreen() {
        this.deathScreen.style.display = 'none';
    }

    updateDeathTimer(seconds) {
        this.respawnTimerText.innerText = `Respawn in ${Math.ceil(seconds)}...`;
    }

    createFPSCounter() {
        // ... handled in Game.js for now, or move here if needed
    }

    createDemoButton() {
        if (this.game.isDemo) return; // Replaced by Camera button in DemoMode

        const btn = document.createElement('a');
        btn.href = '?demo=true';
        btn.innerHTML = `
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 8px; vertical-align: middle;">
                <polygon points="5 3 19 12 5 21 5 3"></polygon>
            </svg>
            <span style="vertical-align: middle;">WATCH DEMO</span>
        `;
        const isMobile = window.innerWidth < 768;
        btn.style.position = 'absolute';
        if (isMobile) {
            btn.style.top = '10px';
            btn.style.left = '10px';
            btn.style.bottom = 'auto';
            // Smaller button on mobile
            btn.style.padding = '8px 16px';
            btn.style.fontSize = '14px';
        } else {
            btn.style.bottom = '20px';
            btn.style.left = '20px';
            btn.style.top = 'auto';
        }
        btn.style.color = 'white';
        btn.style.fontFamily = '"Jura", sans-serif';
        btn.style.fontSize = '18px'; // Bigger
        btn.style.fontWeight = 'bold';
        btn.style.textDecoration = 'none';
        btn.style.border = '2px solid rgba(255, 255, 255, 0.5)';
        btn.style.padding = '12px 24px'; // Bigger
        btn.style.backgroundColor = 'rgba(0, 0, 0, 0.6)';
        btn.style.borderRadius = '6px';
        btn.style.transition = 'all 0.2s';
        btn.style.display = 'flex';
        btn.style.alignItems = 'center';
        btn.style.zIndex = '3001';

        btn.onmouseenter = () => {
            btn.style.backgroundColor = 'rgba(255, 255, 255, 0.15)';
            btn.style.borderColor = 'white';
            btn.style.transform = 'scale(1.05)';
        };
        btn.onmouseleave = () => {
            btn.style.backgroundColor = 'rgba(0, 0, 0, 0.6)';
            btn.style.borderColor = 'rgba(255, 255, 255, 0.5)';
            btn.style.transform = 'scale(1)';
        };

        this.game.container.appendChild(btn);
    }

    update() {
        // Update components
        for (const component of this.components) {
            if (component.update) component.update();
        }
    }
}
