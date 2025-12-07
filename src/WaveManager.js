import * as THREE from 'three';
import { Minion } from './Minion.js';
import { Balance, computeMinionStats } from './Balance.js';

export class WaveManager {
    constructor(game) {
        this.game = game;
        this.spawnTimer = 0;
        this.waveIndex = 0;
        this.nextWaveTime = Balance.minions.firstWaveTime;

        // Define Paths
        // Blue Base: (-90, 0, 90)
        // Red Base: (90, 0, -90)

        // Blue Paths
        this.bluePaths = {
            top: [
                new THREE.Vector3(-90, 0, 90),
                new THREE.Vector3(-90, 0, -90), // Top Corner
                new THREE.Vector3(90, 0, -90)
            ],
            mid: [
                new THREE.Vector3(-90, 0, 90),
                new THREE.Vector3(0, 0, 0),     // Center
                new THREE.Vector3(90, 0, -90)
            ],
            bot: [
                new THREE.Vector3(-90, 0, 90),
                new THREE.Vector3(90, 0, 90),   // Bot Corner
                new THREE.Vector3(90, 0, -90)
            ]
        };

        // Red Paths (Reverse of Blue, essentially)
        this.redPaths = {
            top: [
                new THREE.Vector3(90, 0, -90),
                new THREE.Vector3(-90, 0, -90), // Top Corner
                new THREE.Vector3(-90, 0, 90)
            ],
            mid: [
                new THREE.Vector3(90, 0, -90),
                new THREE.Vector3(0, 0, 0),     // Center
                new THREE.Vector3(-90, 0, 90)
            ],
            bot: [
                new THREE.Vector3(90, 0, -90),
                new THREE.Vector3(90, 0, 90),   // Bot Corner
                new THREE.Vector3(-90, 0, 90)
            ]
        };

        this.createPathVisuals();
    }

    createPathVisuals() {
        const material = new THREE.LineBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.3 });

        // Helper to draw a path
        const drawPath = (points) => {
            const geometry = new THREE.BufferGeometry().setFromPoints(points);
            const line = new THREE.Line(geometry, material);
            // Lift slightly to avoid z-fighting
            line.position.y = 0.5;
            this.game.scene.add(line);
        };

        drawPath(this.bluePaths.top);
        drawPath(this.bluePaths.mid);
        drawPath(this.bluePaths.bot);
    }

    update(delta, gameTimeSeconds) {
        // Wave timing based on global game time
        if (gameTimeSeconds >= this.nextWaveTime) {
            this.spawnWave(gameTimeSeconds);
            this.waveIndex++;
            this.nextWaveTime += Balance.minions.waveInterval;
        }
    }

    spawnWave(gameTimeSeconds) {
        console.log("Spawning Wave!", this.waveIndex);

        const lanes = ['top', 'mid', 'bot'];

        const isSiegeWave = (this.waveIndex % 3 === 0);

        lanes.forEach(lane => {
            // Spawn Blue Minions: 3 melee, 3 caster
            for (let i = 0; i < 3; i++) {
                setTimeout(() => {
                    const stats = computeMinionStats('melee', gameTimeSeconds);
                    const minion = new Minion(this.game.scene, 'blue', this.bluePaths[lane], stats);
                    this.game.minions.push(minion);
                    this.game.registerHoverable(minion, minion.mesh);
                }, i * 500);
            }
            for (let i = 0; i < 3; i++) {
                setTimeout(() => {
                    const stats = computeMinionStats('caster', gameTimeSeconds);
                    const minion = new Minion(this.game.scene, 'blue', this.bluePaths[lane], stats);
                    this.game.minions.push(minion);
                    this.game.registerHoverable(minion, minion.mesh);
                }, 1500 + i * 500);
            }
            if (isSiegeWave) {
                setTimeout(() => {
                    const stats = computeMinionStats('siege', gameTimeSeconds);
                    const minion = new Minion(this.game.scene, 'blue', this.bluePaths[lane], stats);
                    this.game.minions.push(minion);
                    this.game.registerHoverable(minion, minion.mesh);
                }, 3200);
            }

            // Spawn Red Minions: mirrored
            for (let i = 0; i < 3; i++) {
                setTimeout(() => {
                    const stats = computeMinionStats('melee', gameTimeSeconds);
                    const minion = new Minion(this.game.scene, 'red', this.redPaths[lane], stats);
                    this.game.minions.push(minion);
                    this.game.registerHoverable(minion, minion.mesh);
                }, i * 500);
            }
            for (let i = 0; i < 3; i++) {
                setTimeout(() => {
                    const stats = computeMinionStats('caster', gameTimeSeconds);
                    const minion = new Minion(this.game.scene, 'red', this.redPaths[lane], stats);
                    this.game.minions.push(minion);
                    this.game.registerHoverable(minion, minion.mesh);
                }, 1500 + i * 500);
            }
            if (isSiegeWave) {
                setTimeout(() => {
                    const stats = computeMinionStats('siege', gameTimeSeconds);
                    const minion = new Minion(this.game.scene, 'red', this.redPaths[lane], stats);
                    this.game.minions.push(minion);
                    this.game.registerHoverable(minion, minion.mesh);
                }, 3200);
            }
        });
    }
}
