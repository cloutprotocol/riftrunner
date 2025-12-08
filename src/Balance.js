import { createStats } from './Unit.js';

export const Balance = {
  minions: {
    firstWaveTime: 0,      // seconds until first wave (immediate spawn from base)
    waveInterval: 30,       // seconds between waves
    scalingInterval: 90,    // minion stat ramp interval (seconds)
    extraMeleeInterval: 12 * 60, // add +1 melee every 12 minutes (prototype simplification)
    extraMeleeMax: 2,       // cap extra melee to avoid runaway counts
    maxActive: 100           // hard cap on total active minions on map
  },

  minionTemplates: {
    melee: {
      baseHp: 550, // Increased for ~3 tower hits (was 500)
      hpPerInterval: 25,
      baseAd: 20,
      adPerInterval: 2,
      baseArmor: 5,
      armorPerInterval: 1,
      attackRange: 2.0,
      attackSpeed: 0.8,
      moveSpeed: 6.0,
    },
    caster: {
      baseHp: 320, // Increased for durability (was 300)
      hpPerInterval: 15,
      baseAd: 26,
      adPerInterval: 3,
      baseArmor: 0,
      armorPerInterval: 0.5,
      attackRange: 6.0,
      attackSpeed: 0.8,
      moveSpeed: 6.0,
    },
    siege: {
      baseHp: 800,
      hpPerInterval: 40,
      baseAd: 35,
      adPerInterval: 4,
      baseArmor: 10,
      armorPerInterval: 1.5,
      attackRange: 7.5,
      attackSpeed: 0.7,
      moveSpeed: 5.5,
    },
    // Not spawned yet (requires inhibitors), but keep template ready
    super: {
      baseHp: 1800,
      hpPerInterval: 80,
      baseAd: 90,
      adPerInterval: 6,
      baseArmor: 30,
      armorPerInterval: 2.5,
      attackRange: 6.5,
      attackSpeed: 0.8,
      moveSpeed: 5.75,
    },
  },

  towerTemplates: {
    outer: {
      baseHp: 2500,
      hpPerMinute: 50,
      baseAd: 250, // Increased to 250 for punchier hits
      adPerMinute: 8,
      baseArmor: 25,
      armorPerMinute: 1,
      attackRange: 30.0,
      attackSpeed: 1.0,
    },
  },

  championTemplate: {
    baseHp: 600,
    hpPerLevel: 90,
    baseMana: 300,
    manaPerLevel: 40,
    baseAd: 60,
    adPerLevel: 3,
    baseArmor: 30,
    armorPerLevel: 4,
    baseMr: 30,
    mrPerLevel: 1.25,
    baseAp: 0,
    apPerLevel: 0,
    baseManaRegen: 6,
    manaRegenPerLevel: 0.5,
    baseMoveSpeed: 20,
  },

  xp: {
    perMeleeMinion: 60,
    perCasterMinion: 30,
    perSiegeMinion: 90,
    perTower: 250,
    perNexus: 500,
    killBase: 150,
    assistBase: 100,
  },

  gold: {
    melee: 21,
    caster: 14,
    siege: 60,
    tower: 250,
    nexus: 0,
    killBase: 300,
    assistBase: 150,
  },
};

export function getScalingIntervals(gameTimeSeconds) {
  return Math.floor(gameTimeSeconds / Balance.minions.scalingInterval);
}

export function computeMinionStats(type, gameTimeSeconds) {
  const t = Balance.minionTemplates[type];
  const n = getScalingIntervals(gameTimeSeconds);

  // Scaling Formula: Base + (PerInterval * n)
  return createStats(
    t.baseHp + (t.hpPerInterval * n),
    t.baseAd + (t.adPerInterval * n),
    t.attackRange,
    t.attackSpeed,
    t.baseArmor + (t.armorPerInterval * n),
    t.moveSpeed,
    0 // magicResist placeholder
  );
}

export function computeTowerStats(type, gameTimeSeconds) {
  const t = Balance.towerTemplates[type];
  const minutes = gameTimeSeconds / 60;
  return createStats(
    t.baseHp + t.hpPerMinute * minutes,
    t.baseAd + t.adPerMinute * minutes,
    t.attackRange,
    t.attackSpeed,
    t.baseArmor + t.armorPerMinute * minutes,
    0,
    0
  );
}

export function computeChampionStats(level) {
  const c = Balance.championTemplate;
  const stats = createStats(
    c.baseHp + c.hpPerLevel * (level - 1),
    c.baseAd + c.adPerLevel * (level - 1),
    10, // base attack range placeholder
    1.0, // base attack speed
    c.baseArmor + c.armorPerLevel * (level - 1),
    c.baseMoveSpeed,
    c.baseMr + c.mrPerLevel * (level - 1)
  );
  // Champion-specific extensions
  stats.abilityPower = c.baseAp + c.apPerLevel * (level - 1);
  stats.maxMana = c.baseMana + c.manaPerLevel * (level - 1);
  stats.mana = stats.maxMana;
  stats.manaRegen = c.baseManaRegen + c.manaRegenPerLevel * (level - 1);
  stats.level = level;
  return stats;
}

// Simple XP curve: floor(100 * n^1.5)
export function xpForLevel(nextLevel) {
  if (nextLevel <= 1) return 0;
  return Math.floor(100 * Math.pow(nextLevel, 1.5));
}
