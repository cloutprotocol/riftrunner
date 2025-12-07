import * as THREE from 'three';
import { Minion } from './Minion.js';
import { Balance, computeMinionStats } from './Balance.js';
import { LANES, getLanePath } from './Lanes.js';

export class WaveManager {
    constructor(game) {
        this.game = game;
        this.spawnTimer = 0;
        this.waveIndex = 0; // Will increment to 1 on first spawn
        this.dev = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) || false;
        this.nextWaveTime = this.dev ? 2 : Balance.minions.firstWaveTime;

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
            // Red paths overlap mostly, but good to visualize if needed
            // drawPath(getLanePath('red', lane)); 
        }
    }

    update(delta, gameTimeSeconds) {
        if (gameTimeSeconds >= this.nextWaveTime) {
            console.log('Triggering Wave Spawn!');
            this.spawnWave(gameTimeSeconds);
            this.waveIndex++;
            this.nextWaveTime += this.dev ? 15 : Balance.minions.waveInterval;
            console.log('Next wave at:', this.nextWaveTime);
        }
    }

    spawnWave(gameTimeSeconds) {
        // waveIndex is 0 initially, becomes 1 on first spawn call
        // So wave 1 is index 0 here? No, we increment after spawn in update.
        // Let's treat current this.waveIndex as the one being spawned? 
        // In update: spawnWave -> waveIndex++. So first wave is index 0?
        // PRD says "Wave index starts at 1 for the first spawned wave".
        // Let's adjust: update increments AFTER spawn. So first wave is 0?
        // Let's fix update loop to increment BEFORE or pass index.
        // Actually, let's just use waveIndex + 1 as the "Game Wave Number".

        const waveNumber = this.waveIndex + 1;
        console.log('Spawning Wave!', waveNumber);

        const lanes = LANES;
        // Cannon wave every 3rd wave (3, 6, 9...)
        const isSiegeWave = (waveNumber % 3 === 0);

        lanes.forEach((lane) => {
            // Blue spawns
            this.spawnMinionGroup('blue', lane, 'melee', 3, 0, gameTimeSeconds);
            this.spawnMinionGroup('blue', lane, 'caster', 3, 1500, gameTimeSeconds);
            if (isSiegeWave) {
                this.spawnMinionGroup('blue', lane, 'siege', 1, 3200, gameTimeSeconds);
            }

            // Red spawns
            this.spawnMinionGroup('red', lane, 'melee', 3, 0, gameTimeSeconds);
            this.spawnMinionGroup('red', lane, 'caster', 3, 1500, gameTimeSeconds);
            if (isSiegeWave) {
                this.spawnMinionGroup('red', lane, 'siege', 1, 3200, gameTimeSeconds);
            }
        });
    }

    spawnMinionGroup(team, lane, type, count, delayStart, gameTime) {
        for (let i = 0; i < count; i++) {
            setTimeout(() => {
                const stats = computeMinionStats(type, gameTime);
                const path = getLanePath(team, lane);
                const m = new Minion(this.game.scene, team, path, stats);
                this.game.minions.push(m);
                this.game.registerHoverable(m, m.mesh);

                // Slight random offset to avoid perfect stacking
                m.mesh.position.x += (Math.random() - 0.5) * 1.5;
                m.mesh.position.z += (Math.random() - 0.5) * 1.5;
            }, delayStart + i * 600); // 600ms spacing
        }
    }
}
