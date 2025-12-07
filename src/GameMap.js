import * as THREE from 'three';
import { Tower } from './Tower.js';
import { Nexus } from './Nexus.js';

export class GameMap {
    constructor(scene, game) {
        this.scene = scene;
        this.game = game; // Need game for Nexus
        this.obstacles = [];
        this.towers = [];
        this.nexuses = [];
        this.createMap();
    }

    createMap() {
        // Ground Plane
        const groundGeo = new THREE.PlaneGeometry(200, 200);
        const groundMat = new THREE.MeshStandardMaterial({ color: 0x334433, roughness: 0.8 });
        this.ground = new THREE.Mesh(groundGeo, groundMat);
        this.ground.rotation.x = -Math.PI / 2;
        this.ground.receiveShadow = true;
        this.scene.add(this.ground);

        // Lanes (Visuals)
        // Mid Lane Visual
        const midGeo = new THREE.PlaneGeometry(280, 20);
        const laneMat = new THREE.MeshStandardMaterial({ color: 0x667766 });
        const midLane = new THREE.Mesh(midGeo, laneMat);
        midLane.rotation.x = -Math.PI / 2;
        midLane.rotation.z = -Math.PI / 4; // Diagonal
        midLane.position.y = 0.01;
        midLane.receiveShadow = true;
        this.scene.add(midLane);

        // Top Lane Visuals (Left + Top edge)
        // Left strip
        const topSideGeo = new THREE.PlaneGeometry(20, 180);
        const topSide = new THREE.Mesh(topSideGeo, laneMat);
        topSide.rotation.x = -Math.PI / 2;
        topSide.position.set(-90, 0.01, 0);
        topSide.receiveShadow = true;
        this.scene.add(topSide);

        // Top strip
        const topTopGeo = new THREE.PlaneGeometry(180, 20);
        const topTop = new THREE.Mesh(topTopGeo, laneMat);
        topTop.rotation.x = -Math.PI / 2;
        topTop.position.set(0, 0.01, -90);
        topTop.receiveShadow = true;
        this.scene.add(topTop);

        // Bot Lane Visuals (Bottom + Right edge)
        // Bottom strip
        const botBotGeo = new THREE.PlaneGeometry(180, 20);
        const botBot = new THREE.Mesh(botBotGeo, laneMat);
        botBot.rotation.x = -Math.PI / 2;
        botBot.position.set(0, 0.01, 90);
        botBot.receiveShadow = true;
        this.scene.add(botBot);

        // Right strip
        const botRightGeo = new THREE.PlaneGeometry(20, 180);
        const botRight = new THREE.Mesh(botRightGeo, laneMat);
        botRight.rotation.x = -Math.PI / 2;
        botRight.position.set(90, 0.01, 0);
        botRight.receiveShadow = true;
        this.scene.add(botRight);

        // River (Diagonal crossing Mid)
        const riverGeo = new THREE.PlaneGeometry(280, 15);
        const riverMat = new THREE.MeshStandardMaterial({ color: 0x335588 });
        const river = new THREE.Mesh(riverGeo, riverMat);
        river.rotation.x = -Math.PI / 2;
        river.rotation.z = Math.PI / 4; // Crosses mid
        river.position.y = 0.02;
        river.receiveShadow = true;
        this.scene.add(river);

        // Walls / Jungle (Obstacles)
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x223322 });

        // Quadrant 1 (Top-Left of Mid)
        this.createObstacle(new THREE.BoxGeometry(60, 10, 60), -40, 5, -40, wallMat);

        // Quadrant 2 (Top-Right of Mid)
        this.createObstacle(new THREE.BoxGeometry(60, 10, 60), 40, 5, -40, wallMat);

        // Quadrant 3 (Bot-Left of Mid)
        this.createObstacle(new THREE.BoxGeometry(60, 10, 60), -40, 5, 40, wallMat);

        // Quadrant 4 (Bot-Right of Mid)
        this.createObstacle(new THREE.BoxGeometry(60, 10, 60), 40, 5, 40, wallMat);

        // Outer Boundaries
        this.createObstacle(new THREE.BoxGeometry(220, 20, 10), 0, 10, -105, wallMat); // Top
        this.createObstacle(new THREE.BoxGeometry(220, 20, 10), 0, 10, 105, wallMat); // Bottom
        this.createObstacle(new THREE.BoxGeometry(10, 20, 220), -105, 10, 0, wallMat); // Left
        this.createObstacle(new THREE.BoxGeometry(10, 20, 220), 105, 10, 0, wallMat); // Right

        // Bases
        const baseGeo = new THREE.BoxGeometry(20, 10, 20);
        const blueBaseMat = new THREE.MeshStandardMaterial({ color: 0x0000ff });
        const redBaseMat = new THREE.MeshStandardMaterial({ color: 0xff0000 });

        const blueBase = new THREE.Mesh(baseGeo, blueBaseMat);
        blueBase.position.set(-90, 5, 90); // Bottom Left
        blueBase.castShadow = true;
        blueBase.receiveShadow = true;
        this.scene.add(blueBase);
        this.obstacles.push(new THREE.Box3().setFromObject(blueBase));

        const redBase = new THREE.Mesh(baseGeo, redBaseMat);
        redBase.position.set(90, 5, -90); // Top Right
        redBase.castShadow = true;
        redBase.receiveShadow = true;
        this.scene.add(redBase);
        this.obstacles.push(new THREE.Box3().setFromObject(redBase));

        // Nexus
        this.createNexus(-90, 90, 'blue');
        this.createNexus(90, -90, 'red');

        // Towers
        this.createTowers();
    }

    createNexus(x, z, team) {
        const nexus = new Nexus(this.scene, new THREE.Vector3(x, 0, z), team, this.game);
        this.nexuses.push(nexus);
        this.obstacles.push(nexus.collider);
        if (this.game && this.game.registerHoverable) {
            this.game.registerHoverable(nexus, nexus.group);
        }
    }

    createTowers() {
        // Blue Team (Bottom Left)
        // Mid Lane
        this.createTower(-60, 60, 'blue'); // Inner
        this.createTower(-30, 30, 'blue'); // Outer

        // Top Lane
        this.createTower(-90, 40, 'blue'); // Inner
        this.createTower(-90, -20, 'blue'); // Outer

        // Bot Lane
        this.createTower(-40, 90, 'blue'); // Inner
        this.createTower(20, 90, 'blue'); // Outer

        // Nexus Towers
        this.createTower(-80, 80, 'blue');
        this.createTower(-75, 85, 'blue');

        // Red Team (Top Right)
        // Mid Lane
        this.createTower(60, -60, 'red'); // Inner
        this.createTower(30, -30, 'red'); // Outer

        // Top Lane
        this.createTower(40, -90, 'red'); // Inner
        this.createTower(-20, -90, 'red'); // Outer

        // Bot Lane
        this.createTower(90, -40, 'red'); // Inner
        this.createTower(90, 20, 'red'); // Outer

        // Nexus Towers
        this.createTower(80, -80, 'red');
        this.createTower(75, -85, 'red');
    }

    createTower(x, z, team) {
        const tower = new Tower(this.scene, new THREE.Vector3(x, 0, z), team);
        this.towers.push(tower);
        this.obstacles.push(tower.collider);
        if (this.game && this.game.registerHoverable) {
            this.game.registerHoverable(tower, tower.group);
        }
    }

    createLane(x, z, width, length, color, rotation = 0) {
        // Helper if needed, but did manual above for specific layout
    }

    createObstacle(geometry, x, y, z, material) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        const box = new THREE.Box3().setFromObject(mesh);
        this.obstacles.push(box);
    }

    getObstacles() {
        return this.obstacles;
    }
}
