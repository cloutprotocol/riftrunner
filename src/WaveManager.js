import * as THREE from 'three';
import { Minion } from './Minion.js';

export class WaveManager {
    constructor(game) {
        this.game = game;
        this.spawnTimer = 0;
        this.waveInterval = 5; // 5 seconds for testing
        this.minionsPerWave = 3; // Per lane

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

    update(delta) {
        this.spawnTimer -= delta;
        if (this.spawnTimer <= 0) {
            this.spawnWave();
            this.spawnTimer = this.waveInterval;
        }
    }

    spawnWave() {
        console.log("Spawning Wave!");

        const lanes = ['top', 'mid', 'bot'];

        lanes.forEach(lane => {
            // Spawn Blue Minions
            for (let i = 0; i < this.minionsPerWave; i++) {
                setTimeout(() => {
                    const minion = new Minion(this.game.scene, 'blue', this.bluePaths[lane]);
                    this.game.minions.push(minion);
                }, i * 800); // Stagger spawn
            }

            // Spawn Red Minions
            for (let i = 0; i < this.minionsPerWave; i++) {
                setTimeout(() => {
                    const minion = new Minion(this.game.scene, 'red', this.redPaths[lane]);
                    this.game.minions.push(minion);
                }, i * 800);
            }
        });
    }
}
