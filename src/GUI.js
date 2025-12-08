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
        const btn = document.createElement('a');
        btn.href = '?demo=true';
        btn.innerText = 'WATCH DEMO';
        btn.style.position = 'absolute';
        // Move to bottom-left to avoid overlapping debug GUI
        btn.style.bottom = '10px';
        btn.style.left = '10px';
        btn.style.top = '';
        btn.style.right = '';
        btn.style.color = 'white';
        btn.style.fontFamily = '"Jura", sans-serif';
        btn.style.fontSize = '14px';
        btn.style.textDecoration = 'none';
        btn.style.border = '1px solid rgba(255, 255, 255, 0.3)';
        btn.style.padding = '8px 16px';
        btn.style.backgroundColor = 'rgba(0, 0, 0, 0.5)';
        btn.style.borderRadius = '4px';
        btn.style.transition = 'all 0.2s';

        btn.onmouseenter = () => {
            btn.style.backgroundColor = 'rgba(255, 255, 255, 0.1)';
            btn.style.borderColor = 'white';
        };
        btn.onmouseleave = () => {
            btn.style.backgroundColor = 'rgba(0, 0, 0, 0.5)';
            btn.style.borderColor = 'rgba(255, 255, 255, 0.3)';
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
