export const createStats = (maxHp, attackDamage, attackRange, attackSpeed, armor, moveSpeed = 0, magicResist = 0) => ({
    maxHp,
    hp: maxHp,
    attackDamage,
    attackRange,
    attackSpeed,
    armor,
    magicResist,
    moveSpeed,
    dead: false
});

// Simple damage types for future abilities/items
export const DamageType = {
    PHYSICAL: 'physical',
    MAGIC: 'magic',
    TRUE: 'true'
};

export const applyDamage = (targetStats, rawDamage, type = DamageType.PHYSICAL) => {
    if (targetStats.dead) return 0;

    let finalDamage = rawDamage;
    if (type === DamageType.PHYSICAL) {
        const armor = targetStats.armor ?? 0;
        const mult = 100 / (100 + Math.max(-99, armor));
        finalDamage = rawDamage * mult;
    } else if (type === DamageType.MAGIC) {
        const mr = targetStats.magicResist ?? 0;
        const mult = 100 / (100 + Math.max(-99, mr));
        finalDamage = rawDamage * mult;
    } // TRUE damage bypasses resists

    targetStats.hp = Math.max(0, targetStats.hp - finalDamage);

    if (targetStats.hp <= 0) {
        targetStats.dead = true;
    }

    return finalDamage;
};
