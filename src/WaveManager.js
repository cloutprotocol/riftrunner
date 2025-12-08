import * as THREE from 'three';
import { Minion } from './Minion.js';
import { Balance, computeMinionStats } from './Balance.js';
import { LANES, getLanePath } from './Lanes.js';

export class WaveManager {
    constructor(game) {
        this.game = game;
        this.waveIndex = 0; // increments after each wave spawn
        this.dev = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) || false;
        this.nextWaveTime = Balance.minions.firstWaveTime;
        this.maxActive = 100; // Increased from 40 to support larger waves
        this.spawnQueue = [];
        this.spawnsPerFrame = 6; // throttle to avoid bursts
        console.log(`WaveManager: First wave at ${this.nextWaveTime}s`);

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
        this.processSpawnQueue();
    }

    // Time-based siege pattern approximating LoL pacing
    // 0–14m: every 3rd wave, 14–20m: every 2nd, 20m+: every wave
    isSiegeWave(gameTimeSeconds, waveNumber) {
        if (gameTimeSeconds >= 20 * 60) return true;            // 20m+: every wave
        if (gameTimeSeconds >= 14 * 60) return (waveNumber % 2 === 0); // 14–20m: every 2nd
        return (waveNumber % 3 === 0);                           // <14m: every 3rd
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
            // Determine group size for both first and second groups this wave
            const groupSize = 3 + extraMelee; // ensure second group matches first

            // Blue spawns
            this.spawnMinionGroup('blue', lane, 'melee', groupSize, 0, gameTimeSeconds, waveNumber);
            this.spawnMinionGroup('blue', lane, 'caster', groupSize, 1500, gameTimeSeconds, waveNumber);
            if (siegeThisWave) this.spawnMinionGroup('blue', lane, 'siege', 1, 3200, gameTimeSeconds, waveNumber);

            // Red spawns
            this.spawnMinionGroup('red', lane, 'melee', groupSize, 0, gameTimeSeconds, waveNumber);
            this.spawnMinionGroup('red', lane, 'caster', groupSize, 1500, gameTimeSeconds, waveNumber);
            if (siegeThisWave) this.spawnMinionGroup('red', lane, 'siege', 1, 3200, gameTimeSeconds, waveNumber);
        });
    }

    spawnMinionGroup(team, lane, type, count, delayStartMs, gameTimeSeconds, waveNumber) {
        for (let i = 0; i < count; i++) {
            const delay = (delayStartMs || 0) + i * 1200; // 1.2s spacing
            setTimeout(() => {
                // Enqueue spawn so we can respect maxActive cap
                this.spawnQueue.push(() => this.spawnOne(team, lane, type, gameTimeSeconds, waveNumber, i, count));
            }, delay);
        }
    }

    spawnOne(team, lane, type, gameTimeSeconds, waveNumber, formIndex = 0, groupCount = 1) {
        // Capacity check
        if (this.getActiveMinionCount() >= this.maxActive) return false;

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

        // Formation: assign lateral offset across lane width for this group
        // Compute lane normal using first segment (path[0] -> path[1])
        if (path && path.length >= 2) {
            const ax = path[0].x, az = path[0].z;
            const bx = path[1].x, bz = path[1].z;
            let dx = bx - ax, dz = bz - az;
            const len = Math.hypot(dx, dz) || 1;
            dx /= len; dz /= len;
            // Perpendicular in XZ
            const nx = dz, nz = -dx;
            const spacing = type === 'siege' ? 2.2 : (type === 'caster' ? 1.7 : 1.9);
            const center = (groupCount - 1) / 2;
            const lateral = (formIndex - center) * spacing;
            m.lateralOffset = lateral;
            // Apply initial spawn offset to position the unit on its lane file
            m.group.position.x += nx * lateral;
            m.group.position.z += nz * lateral;
            if (typeof m.updateCollider === 'function') m.updateCollider();
        } else {
            // Fallback slight jitter if path malformed
            m.mesh.position.x += (Math.random() - 0.5) * 1.0;
            m.mesh.position.z += (Math.random() - 0.5) * 1.0;
        }

        // Early-wave side-lane speed boost
        if ((lane === 'top' || lane === 'bot') && waveNumber <= 3) {
            m.stats.moveSpeed *= 1.1;
        }
        return true;
    }

    processSpawnQueue() {
        if (!this.spawnQueue.length) return;
        let processed = 0;
        while (this.spawnQueue.length && this.getActiveMinionCount() < this.maxActive && processed < this.spawnsPerFrame) {
            const fn = this.spawnQueue.shift();
            if (typeof fn === 'function') fn();
            processed++;
        }
    }

    getActiveMinionCount() {
        let count = 0;
        for (const m of this.game.minions) {
            if (m.active && !m.stats.dead) count++;
        }
        return count;
    }
}
