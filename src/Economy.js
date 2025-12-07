export class Economy {
    constructor(initialCoins = 500) {
        this.coins = initialCoins;
        this.onChange = null; // optional callback
    }

    getCoins() {
        return this.coins;
    }

    addCoins(amount) {
        this.coins += Math.max(0, amount);
        if (this.onChange) this.onChange(this.coins);
    }

    canAfford(amount) {
        return this.coins >= amount;
    }

    spendIfPossible(amount) {
        if (this.canAfford(amount)) {
            this.coins -= amount;
            if (this.onChange) this.onChange(this.coins);
            return true;
        }
        return false;
    }
}

