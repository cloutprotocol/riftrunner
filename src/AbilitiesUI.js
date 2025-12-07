export class AbilitiesUI {
    constructor(game) {
        this.game = game;
        this.element = document.createElement('div');
        this.element.dataset.interactive = 'true';
        this.element.style.position = 'absolute';
        this.element.style.bottom = '20px';
        this.element.style.left = '50%';
        this.element.style.transform = 'translateX(-50%)';
        this.element.style.display = 'flex';
        this.element.style.flexDirection = 'row';
        this.element.style.alignItems = 'center';
        this.element.style.gap = '10px';
        this.element.style.pointerEvents = 'auto';
        // Small LoL-like panel styling
        this.element.style.background = 'linear-gradient(180deg, rgba(10,16,18,0.95), rgba(15,22,24,0.95))';
        this.element.style.border = '1px solid #6b5730';
        this.element.style.borderRadius = '10px';
        this.element.style.boxShadow = '0 6px 20px rgba(0,0,0,0.5)';
        this.element.style.padding = '8px 12px';
        this.element.style.minWidth = '420px';
        this.element.style.maxWidth = '70vw';
        this.element.style.overflow = 'visible';

        this.slots = {};

        // Avatar (player portrait placeholder)
        this.avatar = this.createAvatar();
        this.element.appendChild(this.avatar.container);

        // Row for ability slots
        this.abilityRow = document.createElement('div');
        this.abilityRow.style.display = 'flex';
        this.abilityRow.style.gap = '6px';
        this.abilityRow.style.justifyContent = 'center';
        this.element.appendChild(this.abilityRow);

        this.createSlot('Q', '#b3ff00ff');
        this.createSlot('W', '#ff00ff');
        this.createSlot('E', '#9900ffff');
        this.createSlot('R', '#ffcc55');

        // Resources row (single line, side-by-side HP/Mana)
        this.resourcesRow = document.createElement('div');
        this.resourcesRow.style.display = 'flex';
        this.resourcesRow.style.gap = '6px';
        this.resourcesRow.style.alignItems = 'center';
        this.resourcesRow.style.flex = '1';
        this.resourcesRow.style.minWidth = '160px';

        this.hpBar = this.createResourceBar('#20c35a', '#10261b', 'HP', 10);
        this.manaBar = this.createResourceBar('#3da0ff', '#0d2742', 'Mana', 10);
        this.hpBar.container.style.minWidth = '130px';
        this.manaBar.container.style.minWidth = '130px';
        this.resourcesRow.appendChild(this.hpBar.container);
        this.resourcesRow.appendChild(this.manaBar.container);
        // Gold badge
        this.goldEl = document.createElement('div');
        this.goldEl.style.marginLeft = '8px';
        this.goldEl.style.padding = '4px 8px';
        this.goldEl.style.border = '1px solid #b18f47';
        this.goldEl.style.borderRadius = '6px';
        this.goldEl.style.color = 'gold';
        this.goldEl.style.fontWeight = '700';
        this.goldEl.style.fontSize = '12px';
        this.goldEl.style.minWidth = '64px';
        this.goldEl.style.textAlign = 'center';
        this.goldEl.textContent = '0g';
        this.resourcesRow.appendChild(this.goldEl);
        this.element.appendChild(this.resourcesRow);
    }

    createSlot(key, color) {
        const slot = document.createElement('div');
        slot.style.width = '36px';
        slot.style.height = '36px';
        slot.style.backgroundColor = '#1e2325';
        // Gold-ish border for LoL-like feel
        slot.style.border = `2px solid #b18f47`;
        slot.style.boxShadow = 'inset 0 1px 0 rgba(255,255,255,0.06), inset 0 -1px 0 rgba(0,0,0,0.6)';
        slot.style.display = 'flex';
        slot.style.justifyContent = 'center';
        slot.style.alignItems = 'center';
        slot.style.color = 'white';
        slot.style.fontWeight = '700';
        slot.style.fontSize = '12px';
        slot.style.position = 'relative';
        slot.innerText = key;

        // Cooldown Overlay
        const overlay = document.createElement('div');
        overlay.style.position = 'absolute';
        overlay.style.bottom = '0';
        overlay.style.left = '0';
        overlay.style.width = '100%';
        overlay.style.height = '0%';
        overlay.style.background = 'linear-gradient(180deg, rgba(0,0,0,0.6), rgba(0,0,0,0.85))';
        overlay.style.transition = 'height 0.1s linear';
        slot.appendChild(overlay);

        this.abilityRow.appendChild(slot);
        this.slots[key.toLowerCase()] = { element: slot, overlay: overlay };
    }

    createAvatar() {
        const container = document.createElement('div');
        container.style.width = '44px';
        container.style.height = '44px';
        container.style.borderRadius = '50%';
        container.style.background = 'radial-gradient(circle at 30% 30%, #ffe680, #8c7a2b)';
        container.style.border = '2px solid #b18f47';
        container.style.position = 'relative';
        container.style.boxShadow = 'inset 0 2px 4px rgba(0,0,0,0.6), 0 0 6px rgba(0,0,0,0.4)';
        container.style.flex = '0 0 auto';

        const badge = document.createElement('div');
        badge.style.position = 'absolute';
        badge.style.right = '-2px';
        badge.style.bottom = '-2px';
        badge.style.width = '16px';
        badge.style.height = '16px';
        badge.style.borderRadius = '50%';
        badge.style.background = '#2c2c2c';
        badge.style.border = '1px solid #b18f47';
        badge.style.color = '#fff';
        badge.style.fontSize = '10px';
        badge.style.fontWeight = '700';
        badge.style.display = 'flex';
        badge.style.alignItems = 'center';
        badge.style.justifyContent = 'center';
        badge.innerText = '1';
        container.appendChild(badge);

        return { container, badge };
    }

    createResourceBar(fillColor, trackColor, labelText, heightPx = 12) {
        const container = document.createElement('div');
        container.style.width = '100%';
        container.style.height = `${heightPx}px`;
        container.style.background = trackColor;
        container.style.border = '1px solid rgba(255,255,255,0.12)';
        container.style.borderRadius = '4px';
        container.style.overflow = 'hidden';
        container.style.position = 'relative';

        const fill = document.createElement('div');
        fill.style.height = '100%';
        fill.style.width = '0%';
        fill.style.background = fillColor;
        fill.style.transition = 'width 0.1s linear';
        container.appendChild(fill);

        const label = document.createElement('div');
        label.style.position = 'absolute';
        label.style.left = '6px';
        label.style.top = '50%';
        label.style.transform = 'translateY(-50%)';
        label.style.fontSize = heightPx <= 10 ? '10px' : '11px';
        label.style.color = '#ffffff';
        label.style.textShadow = '0 1px 2px rgba(0,0,0,0.8)';
        label.innerText = `${labelText}: 0/0`;
        container.appendChild(label);

        return { container, fill, label };
    }

    update() {
        const champion = this.game.champion;
        // Update avatar badge with level (if available)
        if (this.avatar && this.avatar.badge) {
            this.avatar.badge.innerText = `${champion.level ?? 1}`;
        }
        const abilities = champion.abilityManager.abilities;
        const mult = champion.abilityManager.getCooldownMultiplier();
        for (const key in abilities) {
            const ability = abilities[key];
            const slot = this.slots[key];
            if (!slot) continue;
            const cd = ability.getCooldown ? ability.getCooldown() : ability.maxCooldown;
            const effectiveMax = (cd || 0) * mult || 1;
            const pct = Math.max(0, Math.min(1, (ability.currentCooldown || 0) / effectiveMax));
            slot.overlay.style.height = `${pct * 100}%`;
            const hasMana = (champion.stats?.mana ?? 0) >= (ability.getManaCost ? ability.getManaCost() : 0);
            const unlocked = ability.isUnlocked ? ability.isUnlocked(champion.level) : true;
            const ready = (ability.currentCooldown || 0) <= 0;
            const dim = !unlocked || !hasMana || !ready;
            slot.element.style.opacity = dim ? '0.6' : '1.0';
        }

        // HP
        const hp = Math.max(0, Math.floor(champion.stats.hp));
        const maxHp = Math.max(1, Math.floor(champion.stats.maxHp));
        const hpPct = Math.min(1, hp / maxHp);
        this.hpBar.fill.style.width = `${hpPct * 100}%`;
        this.hpBar.label.innerText = `HP: ${hp}/${maxHp}`;

        // Mana (optional)
        const hasMana = typeof champion.stats?.maxMana === 'number' && champion.stats.maxMana > 0;
        this.manaBar.container.style.display = hasMana ? 'block' : 'none';
        if (hasMana) {
            const mana = Math.max(0, Math.floor(champion.stats.mana || 0));
            const maxMana = Math.max(1, Math.floor(champion.stats.maxMana || 1));
            const mpPct = Math.min(1, mana / maxMana);
            this.manaBar.fill.style.width = `${mpPct * 100}%`;
            this.manaBar.label.innerText = `Mana: ${mana}/${maxMana}`;
        }

        // Gold
        const gold = this.game?.economy?.getCoins ? this.game.economy.getCoins() : 0;
        if (this.goldEl) this.goldEl.textContent = `${gold}g`;
    }
}
