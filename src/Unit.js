export const createStats = (maxHp, attackDamage, attackRange, attackSpeed, armor, moveSpeed = 0) => ({
    maxHp,
    hp: maxHp,
    attackDamage,
    attackRange,
    attackSpeed,
    armor,
    moveSpeed,
    dead: false
});

export const applyDamage = (targetStats, rawDamage) => {
    if (targetStats.dead) return 0;

    const armor = targetStats.armor || 0;
    const damageMultiplier = 100 / (100 + armor);
    const finalDamage = rawDamage * damageMultiplier;

    targetStats.hp = Math.max(0, targetStats.hp - finalDamage);

    if (targetStats.hp <= 0) {
        targetStats.dead = true;
    }

    return finalDamage;
};
