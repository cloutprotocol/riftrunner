import { Economy } from './Economy.js';
import * as THREE from 'three';

class ShopItem {
    constructor({ id, name, cost, desc, apply }) {
        this.id = id;
        this.name = name;
        this.cost = cost;
        this.desc = desc;
        this.apply = apply; // function (game)
    }
}

export class Shop {
    constructor(game) {
        this.game = game;
        this.economy = new Economy(500);
        // Expose economy for other systems/agents
        this.game.economy = this.economy;
        this.owned = new Set();
        this.open = false;
        this.inBaseRange = false;
        this.baseRange = 15; // Distance from base to access shop

        // Catalog
        this.items = [
            new ShopItem({
                id: 'boots',
                name: 'Boots of Haste',
                cost: 300,
                desc: '+5 movement speed',
                apply: (game) => { game.champion.speed += 5; }
            }),
            new ShopItem({
                id: 'tome',
                name: 'Tome of Wisdom',
                cost: 400,
                desc: '-10% ability cooldowns',
                apply: (game) => { game.champion.abilityManager.setCooldownMultiplier(0.9); }
            })
        ];

        // UI - Modal overlay
        this.overlay = document.createElement('div');
        this.overlay.dataset.interactive = 'true';
        this.overlay.style.position = 'fixed';
        this.overlay.style.top = '0';
        this.overlay.style.left = '0';
        this.overlay.style.width = '100%';
        this.overlay.style.height = '100%';
        this.overlay.style.backgroundColor = 'rgba(0, 0, 0, 0.7)';
        this.overlay.style.display = 'none';
        this.overlay.style.justifyContent = 'center';
        this.overlay.style.alignItems = 'center';
        this.overlay.style.zIndex = '1000';
        this.overlay.style.pointerEvents = 'auto';

        // Modal container
        this.element = document.createElement('div');
        this.element.dataset.interactive = 'true';
        this.element.style.width = '600px';
        this.element.style.maxHeight = '80vh';
        this.element.style.background = 'rgba(20, 20, 30, 0.95)';
        this.element.style.border = '2px solid #666';
        this.element.style.borderRadius = '8px';
        this.element.style.padding = '20px';
        this.element.style.boxShadow = '0 4px 20px rgba(0, 0, 0, 0.5)';

        // Header
        this.header = document.createElement('div');
        this.header.style.display = 'flex';
        this.header.style.justifyContent = 'space-between';
        this.header.style.alignItems = 'center';
        this.header.style.marginBottom = '16px';
        this.header.style.borderBottom = '1px solid #555';
        this.header.style.paddingBottom = '12px';

        const title = document.createElement('h2');
        title.textContent = 'Shop';
        title.style.margin = '0';
        title.style.color = '#fff';
        this.header.appendChild(title);

        this.goldLabel = document.createElement('div');
        this.goldLabel.style.padding = '8px 12px';
        this.goldLabel.style.background = 'rgba(255, 215, 0, 0.2)';
        this.goldLabel.style.border = '1px solid gold';
        this.goldLabel.style.borderRadius = '4px';
        this.goldLabel.style.fontWeight = 'bold';
        this.goldLabel.style.color = 'gold';
        this.header.appendChild(this.goldLabel);

        this.element.appendChild(this.header);

        // Panel
        this.panel = document.createElement('div');
        this.panel.style.background = 'transparent';
        this.panel.style.padding = '0';
        this.panel.style.maxHeight = 'calc(80vh - 120px)';
        this.panel.style.overflow = 'auto';
        this.panel.style.gap = '12px';
        this.panel.style.display = 'grid';
        this.panel.style.gridTemplateColumns = '1fr 1fr';
        this.panel.style.gridAutoRows = 'minmax(100px, auto)';

        this.itemButtons = new Map();
        for (const item of this.items) {
            const card = document.createElement('div');
            card.style.border = '2px solid #444';
            card.style.borderRadius = '6px';
            card.style.padding = '12px';
            card.style.background = 'rgba(30, 30, 40, 0.9)';
            card.style.transition = 'border-color 0.2s';
            card.addEventListener('mouseenter', () => card.style.borderColor = '#888');
            card.addEventListener('mouseleave', () => card.style.borderColor = '#444');

            const itemTitle = document.createElement('div');
            itemTitle.textContent = `${item.name}`;
            itemTitle.style.fontWeight = 'bold';
            itemTitle.style.marginBottom = '6px';
            itemTitle.style.color = '#fff';
            itemTitle.style.fontSize = '14px';
            card.appendChild(itemTitle);

            const desc = document.createElement('div');
            desc.textContent = item.desc;
            desc.style.fontSize = '12px';
            desc.style.color = '#aaa';
            desc.style.marginBottom = '8px';
            card.appendChild(desc);

            const cost = document.createElement('div');
            cost.textContent = `${item.cost}g`;
            cost.style.fontSize = '13px';
            cost.style.color = 'gold';
            cost.style.fontWeight = 'bold';
            cost.style.marginBottom = '8px';
            card.appendChild(cost);

            const btn = document.createElement('button');
            btn.textContent = 'Buy';
            btn.style.width = '100%';
            btn.style.padding = '6px';
            btn.style.cursor = 'pointer';
            btn.style.border = '1px solid #555';
            btn.style.borderRadius = '4px';
            btn.style.background = '#333';
            btn.style.color = '#fff';
            btn.addEventListener('click', () => this.buy(item));
            card.appendChild(btn);

            this.itemButtons.set(item.id, btn);
            this.panel.appendChild(card);
        }

        this.element.appendChild(this.panel);
        this.overlay.appendChild(this.element);

        // Close button
        const closeBtn = document.createElement('button');
        closeBtn.textContent = 'Close (ESC)';
        closeBtn.style.marginTop = '16px';
        closeBtn.style.padding = '10px';
        closeBtn.style.width = '100%';
        closeBtn.style.cursor = 'pointer';
        closeBtn.style.border = '1px solid #555';
        closeBtn.style.borderRadius = '4px';
        closeBtn.style.background = '#444';
        closeBtn.style.color = '#fff';
        closeBtn.addEventListener('click', () => this.toggle(false));
        this.element.appendChild(closeBtn);

        // In-base indicator (persistent UI)
        this.baseIndicator = document.createElement('div');
        this.baseIndicator.style.position = 'absolute';

        const isMobile = window.innerWidth < 768;
        if (isMobile) {
            this.baseIndicator.style.top = '80px';
            this.baseIndicator.style.left = '20px';
            this.baseIndicator.style.bottom = 'auto';
            this.baseIndicator.textContent = 'Open Shop';
        } else {
            this.baseIndicator.style.bottom = '20px';
            this.baseIndicator.style.left = '20px';
            this.baseIndicator.textContent = 'Press S to open Shop';
        }

        this.baseIndicator.style.padding = '10px 16px';
        this.baseIndicator.style.background = 'rgba(0, 100, 200, 0.8)';
        this.baseIndicator.style.border = '2px solid #0af';
        this.baseIndicator.style.borderRadius = '6px';
        this.baseIndicator.style.color = '#fff';
        this.baseIndicator.style.fontWeight = 'bold';
        this.baseIndicator.style.display = 'none';

        // Allow interaction
        this.baseIndicator.style.pointerEvents = 'auto';
        this.baseIndicator.style.cursor = 'pointer';
        this.baseIndicator.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggle();
        });

        // Touch feedback
        this.baseIndicator.addEventListener('touchstart', (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.toggle();
        }, { passive: false });

        // Keyboard toggle (only when in base)
        window.addEventListener('keydown', (e) => {
            const k = e.key.toLowerCase();
            if (k === 's' && this.inBaseRange) this.toggle();
            if (k === 'escape' && this.open) this.toggle(false);
        });

        // Economy updates
        this.economy.onChange = () => this.update();

        this.update();
    }

    toggle(force) {
        if (!this.inBaseRange && force !== false) return; // Can't open if not in base
        const next = typeof force === 'boolean' ? force : !this.open;
        this.open = next;
        this.overlay.style.display = this.open ? 'flex' : 'none';
        this.update();
    }

    buy(item) {
        if (this.owned.has(item.id)) return;
        if (!this.economy.spendIfPossible(item.cost)) return;
        item.apply(this.game);
        this.owned.add(item.id);
        this.update();
    }

    update() {
        // Check if champion is in base range
        if (this.game.champion && this.game.champion.mesh) {
            const basePos = new THREE.Vector3(-165, 0, 165); // Blue base
            const dist = this.game.champion.mesh.position.distanceTo(basePos);
            this.inBaseRange = dist <= this.baseRange;
            this.baseIndicator.style.display = this.inBaseRange && !this.open ? 'block' : 'none';
        }

        this.goldLabel.textContent = `${this.economy.getCoins()} Gold`;
        for (const it of this.items) {
            const btn = this.itemButtons.get(it.id);
            const owned = this.owned.has(it.id);
            btn.disabled = owned || !this.economy.canAfford(it.cost);
            btn.textContent = owned ? 'Owned' : 'Buy';
            btn.style.background = btn.disabled ? '#222' : '#333';
            btn.style.cursor = btn.disabled ? 'not-allowed' : 'pointer';
        }
    }
}
