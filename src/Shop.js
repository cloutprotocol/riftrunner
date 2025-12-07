import { Economy } from './Economy.js';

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

        // UI
        this.element = document.createElement('div');
        this.element.style.position = 'absolute';
        this.element.style.left = '20px';
        this.element.style.bottom = '20px';
        this.element.style.width = '320px';
        this.element.style.pointerEvents = 'auto';

        // Header
        this.header = document.createElement('div');
        this.header.style.display = 'flex';
        this.header.style.justifyContent = 'space-between';
        this.header.style.alignItems = 'center';
        this.header.style.marginBottom = '8px';

        this.goldLabel = document.createElement('div');
        this.goldLabel.style.padding = '6px 10px';
        this.goldLabel.style.background = 'rgba(0,0,0,0.6)';
        this.goldLabel.style.border = '1px solid #555';
        this.goldLabel.style.fontWeight = 'bold';
        this.header.appendChild(this.goldLabel);

        this.toggleBtn = document.createElement('button');
        this.toggleBtn.textContent = 'Shop (S)';
        this.toggleBtn.style.padding = '6px 10px';
        this.toggleBtn.style.cursor = 'pointer';
        this.toggleBtn.addEventListener('click', () => this.toggle());
        this.header.appendChild(this.toggleBtn);

        this.element.appendChild(this.header);

        // Panel
        this.panel = document.createElement('div');
        this.panel.style.display = 'none';
        this.panel.style.background = 'rgba(0,0,0,0.75)';
        this.panel.style.border = '1px solid #555';
        this.panel.style.padding = '10px';
        this.panel.style.maxHeight = '260px';
        this.panel.style.overflow = 'auto';
        this.panel.style.gap = '8px';
        this.panel.style.display = 'grid';
        this.panel.style.gridTemplateColumns = '1fr 1fr';
        this.panel.style.gridAutoRows = 'minmax(80px, auto)';

        this.itemButtons = new Map();
        for (const item of this.items) {
            const card = document.createElement('div');
            card.style.border = '1px solid #444';
            card.style.padding = '8px';
            card.style.background = '#222';

            const title = document.createElement('div');
            title.textContent = `${item.name}`;
            title.style.fontWeight = 'bold';
            title.style.marginBottom = '4px';
            card.appendChild(title);

            const desc = document.createElement('div');
            desc.textContent = item.desc;
            desc.style.fontSize = '12px';
            desc.style.color = '#ccc';
            desc.style.marginBottom = '6px';
            card.appendChild(desc);

            const cost = document.createElement('div');
            cost.textContent = `Cost: ${item.cost}`;
            cost.style.fontSize = '12px';
            cost.style.marginBottom = '6px';
            card.appendChild(cost);

            const btn = document.createElement('button');
            btn.textContent = 'Buy';
            btn.style.width = '100%';
            btn.style.cursor = 'pointer';
            btn.addEventListener('click', () => this.buy(item));
            card.appendChild(btn);

            this.itemButtons.set(item.id, btn);
            this.panel.appendChild(card);
        }

        this.element.appendChild(this.panel);

        // Keyboard toggle
        window.addEventListener('keydown', (e) => {
            const k = e.key.toLowerCase();
            if (k === 's') this.toggle();
            if (k === 'escape' && this.open) this.toggle(false);
        });

        // Economy updates
        this.economy.onChange = () => this.update();

        this.update();
    }

    toggle(force) {
        const next = typeof force === 'boolean' ? force : !this.open;
        this.open = next;
        this.panel.style.display = this.open ? 'grid' : 'none';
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
        this.goldLabel.textContent = `Gold: ${this.economy.getCoins()}`;
        for (const it of this.items) {
            const btn = this.itemButtons.get(it.id);
            const owned = this.owned.has(it.id);
            btn.disabled = owned || !this.economy.canAfford(it.cost);
            btn.textContent = owned ? 'Owned' : 'Buy';
        }
    }
}
