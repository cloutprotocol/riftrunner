import * as THREE from 'three';
import { Minion } from './Minion.js';
import { Balance, computeMinionStats } from './Balance.js';
import { LANES, getLanePath } from './Lanes.js';

export class WaveManager {
    constructor(game) {
        this.game = game;
        this.waveIndex = 0; // increments after each wave spawn
        this.dev = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) || false;
        const fastStart = this.dev || this.game.isDemo;
        this.nextWaveTime = fastStart ? 2 : Balance.minions.firstWaveTime;
        console.log(`WaveManager: First wave at ${this.nextWaveTime}s (Dev: ${this.dev}, Demo: ${this.game.isDemo})`);

        this.createPathVisuals();
    }

    createPathVisuals() {
        const material = new THREE.LineBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.25 });
        const drawPath = (points) => {
            const geometry = new THREE.BufferGeometry().setFromPoints(points);
            const line = new THREE.Line(geometry, material);
            line.position.y = 0.5;
            this.game.scene.add(line);
        };
        for (const lane of LANES) {
            drawPath(getLanePath('blue', lane));
        }
    }

    update(delta, gameTimeSeconds) {
        if (gameTimeSeconds >= this.nextWaveTime) {
            this.spawnWave(gameTimeSeconds);
            this.waveIndex++;
            this.nextWaveTime += this.dev ? 15 : Balance.minions.waveInterval;
        }
    }

    // Time-based siege pattern matching LoL pacing
    isSiegeWave(gameTimeSeconds, waveNumber) {
        if (gameTimeSeconds >= 25 * 60) return true; // After 25: every wave
        if (gameTimeSeconds >= 15 * 60) return (waveNumber % 2 === 0); // 15–25: every 2nd
        return (waveNumber % 3 === 0); // Before 15: 6/6/7
    }

    // Extra melee scaling over time (prototype simplification)
    extraMeleeCount(gameTimeSeconds) {
        const intv = Balance.minions.extraMeleeInterval || (12 * 60);
        const max = Balance.minions.extraMeleeMax || 2;
        return Math.min(max, Math.floor(gameTimeSeconds / intv));
    }

    spawnWave(gameTimeSeconds) {
        const waveNumber = this.waveIndex + 1;
        const siegeThisWave = this.isSiegeWave(gameTimeSeconds, waveNumber);
        const extraMelee = this.extraMeleeCount(gameTimeSeconds);

        LANES.forEach((lane) => {
            // Blue spawns
            this.spawnMinionGroup('blue', lane, 'melee', 3 + extraMelee, 0, gameTimeSeconds, waveNumber);
            this.spawnMinionGroup('blue', lane, 'caster', 3, 1500, gameTimeSeconds, waveNumber);
            if (siegeThisWave) this.spawnMinionGroup('blue', lane, 'siege', 1, 3200, gameTimeSeconds, waveNumber);

            // Red spawns
            this.spawnMinionGroup('red', lane, 'melee', 3 + extraMelee, 0, gameTimeSeconds, waveNumber);
            this.spawnMinionGroup('red', lane, 'caster', 3, 1500, gameTimeSeconds, waveNumber);
            if (siegeThisWave) this.spawnMinionGroup('red', lane, 'siege', 1, 3200, gameTimeSeconds, waveNumber);
        });
    }

    spawnMinionGroup(team, lane, type, count, delayStartMs, gameTimeSeconds, waveNumber) {
        for (let i = 0; i < count; i++) {
            const delay = (delayStartMs || 0) + i * 1200; // 1.2s spacing
            setTimeout(() => {
                const stats = computeMinionStats(type, gameTimeSeconds);
                const path = getLanePath(team, lane);
                const m = new Minion(this.game.scene, team, path, stats, type);
                this.game.minions.push(m);
                this.game.registerHoverable(m, m.mesh);

                // Assign XP/Gold value based on type
                if (type === 'melee') m.xpValue = Balance.xp.perMeleeMinion;
                else if (type === 'caster') m.xpValue = Balance.xp.perCasterMinion;
                else if (type === 'siege') m.xpValue = Balance.xp.perSiegeMinion;
                if (type === 'melee') m.goldValue = Balance.gold.melee;
                else if (type === 'caster') m.goldValue = Balance.gold.caster;
                else if (type === 'siege') m.goldValue = Balance.gold.siege;

                // Slight random offset to avoid perfect stacking
                m.mesh.position.x += (Math.random() - 0.5) * 1.5;
                m.mesh.position.z += (Math.random() - 0.5) * 1.5;

                // Optional: small early-wave side-lane speed boost to sync early clashes a bit better
                if ((lane === 'top' || lane === 'bot') && waveNumber <= 3) {
                    m.stats.moveSpeed *= 1.1;
                }
            }, delay);
        }
    }
}
