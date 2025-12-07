export class AbilitiesUI {
    constructor(game) {
        this.game = game;
        this.element = document.createElement('div');
        this.element.style.position = 'absolute';
        this.element.style.bottom = '20px';
        this.element.style.left = '50%';
        this.element.style.transform = 'translateX(-50%)';
        this.element.style.display = 'flex';
        this.element.style.gap = '10px';
        this.element.style.pointerEvents = 'auto';

        this.slots = {};
        this.createSlot('Q', '#b3ff00ff');
        this.createSlot('W', '#ff00ff');
        this.createSlot('E', '#9900ffff');
    }

    createSlot(key, color) {
        const slot = document.createElement('div');
        slot.style.width = '50px';
        slot.style.height = '50px';
        slot.style.backgroundColor = '#333';
        slot.style.border = `2px solid ${color}`;
        slot.style.display = 'flex';
        slot.style.justifyContent = 'center';
        slot.style.alignItems = 'center';
        slot.style.color = 'white';
        slot.style.fontWeight = 'bold';
        slot.style.fontSize = '20px';
        slot.style.position = 'relative';
        slot.innerText = key;

        // Cooldown Overlay
        const overlay = document.createElement('div');
        overlay.style.position = 'absolute';
        overlay.style.bottom = '0';
        overlay.style.left = '0';
        overlay.style.width = '100%';
        overlay.style.height = '0%';
        overlay.style.backgroundColor = 'rgba(0, 0, 0, 0.7)';
        overlay.style.transition = 'height 0.1s linear';
        slot.appendChild(overlay);

        this.element.appendChild(slot);
        this.slots[key.toLowerCase()] = { element: slot, overlay: overlay };
    }

    update() {
        const abilities = this.game.champion.abilityManager.abilities;
        const mult = this.game.champion.abilityManager.getCooldownMultiplier();
        for (const key in abilities) {
            const ability = abilities[key];
            const slot = this.slots[key];
            if (slot) {
                const effectiveMax = ability.maxCooldown * mult;
                const pct = Math.max(0, ability.currentCooldown / effectiveMax);
                slot.overlay.style.height = `${pct * 100}%`;
            }
        }
    }
}
