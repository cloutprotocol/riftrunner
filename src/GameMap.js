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
        // Ground Plane (375x375) - Floating Board Look
        const groundGeo = new THREE.BoxGeometry(375, 375, 5); // Add thickness
        const groundMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 }); // Deep black/grey
        this.ground = new THREE.Mesh(groundGeo, groundMat);
        this.ground.rotation.x = -Math.PI / 2;
        this.ground.position.y = -2.5; // Top surface at 0
        this.ground.receiveShadow = true;
        this.scene.add(this.ground);

        // Lane Material - High Contrast
        const laneMat = new THREE.MeshStandardMaterial({ color: 0x445566, roughness: 0.5 }); // Slate blue-grey

        // Mid Lane (Diagonal)
        const midGeo = new THREE.PlaneGeometry(525, 14);
        const midLane = new THREE.Mesh(midGeo, laneMat);
        midLane.rotation.x = -Math.PI / 2;
        midLane.rotation.z = -Math.PI / 4;
        midLane.position.y = 0.01;
        midLane.receiveShadow = true;
        this.scene.add(midLane);

        // Top Lane (Left + Top)
        // Left Strip
        const leftGeo = new THREE.PlaneGeometry(14, 330);
        const leftLane = new THREE.Mesh(leftGeo, laneMat);
        leftLane.rotation.x = -Math.PI / 2;
        leftLane.position.set(-165, 0.01, 0);
        leftLane.receiveShadow = true;
        this.scene.add(leftLane);

        // Top Strip
        const topGeo = new THREE.PlaneGeometry(330, 14);
        const topLane = new THREE.Mesh(topGeo, laneMat);
        topLane.rotation.x = -Math.PI / 2;
        topLane.position.set(0, 0.01, -165);
        topLane.receiveShadow = true;
        this.scene.add(topLane);

        // Bot Lane (Bottom + Right)
        // Bottom Strip
        const botGeo = new THREE.PlaneGeometry(330, 14);
        const botLane = new THREE.Mesh(botGeo, laneMat);
        botLane.rotation.x = -Math.PI / 2;
        botLane.position.set(0, 0.01, 165);
        botLane.receiveShadow = true;
        this.scene.add(botLane);

        // Right Strip
        const rightGeo = new THREE.PlaneGeometry(14, 330);
        const rightLane = new THREE.Mesh(rightGeo, laneMat);
        rightLane.rotation.x = -Math.PI / 2;
        rightLane.position.set(165, 0.01, 0);
        rightLane.receiveShadow = true;
        this.scene.add(rightLane);

        // River (Diagonal crossing Mid)
        const riverGeo = new THREE.PlaneGeometry(600, 24); // Slightly narrower river too
        const riverMat = new THREE.MeshStandardMaterial({ color: 0x113355, roughness: 0.2 }); // Deep water blue
        const river = new THREE.Mesh(riverGeo, riverMat);
        river.rotation.x = -Math.PI / 2;
        river.rotation.z = Math.PI / 4;
        river.position.y = 0.02;
        river.receiveShadow = true;
        this.scene.add(river);

        // Jungle Walls (Obstacles)
        const wallMat = new THREE.MeshStandardMaterial({ color: 0x151515 }); // Dark walls

        // Helper to create jungle quadrants (hollow center)
        const createJungleQuadrant = (cx, cz) => {
            // 4 blocks at corners of the 90x90 area
            // Block size 35x35, offset +/- 27.5
            const size = 35;
            const offset = 27.5;
            const h = 15;

            const geo = new THREE.BoxGeometry(size, h, size);

            this.createObstacle(geo, cx - offset, h / 2, cz - offset, wallMat);
            this.createObstacle(geo, cx + offset, h / 2, cz - offset, wallMat);
            this.createObstacle(geo, cx - offset, h / 2, cz + offset, wallMat);
            this.createObstacle(geo, cx + offset, h / 2, cz + offset, wallMat);
        };

        // Jungle - Large Diamond Nodes
        // Q1 (Top-Left)
        this.createDiamondObstacle(-75, -75, 50);
        // Q4 (Bot-Right)
        this.createDiamondObstacle(75, 75, 50);

        // Add some smaller diamonds to "carve" more interesting shapes?
        this.createDiamondObstacle(-40, -100, 20);
        this.createDiamondObstacle(-100, -40, 20);

        this.createDiamondObstacle(40, 100, 20);
        this.createDiamondObstacle(100, 40, 20);

        // Removed Q2 and Q3 as they block the diagonal Mid Lane

        // Outer Boundaries - Lowered
        this.createObstacle(new THREE.BoxGeometry(390, 4, 10), 0, 2, -195, wallMat); // Top
        this.createObstacle(new THREE.BoxGeometry(390, 4, 10), 0, 2, 195, wallMat); // Bottom
        this.createObstacle(new THREE.BoxGeometry(10, 4, 390), -195, 2, 0, wallMat); // Left
        this.createObstacle(new THREE.BoxGeometry(10, 4, 390), 195, 2, 0, wallMat); // Right

        // Bases (Platforms)
        const baseGeo = new THREE.BoxGeometry(45, 0.2, 45);
        const blueBaseMat = new THREE.MeshStandardMaterial({ color: 0x000044 });
        const redBaseMat = new THREE.MeshStandardMaterial({ color: 0x440000 });

        // Blue Base (Bottom Left)
        const blueBase = new THREE.Mesh(baseGeo, blueBaseMat);
        blueBase.position.set(-165, 0.1, 165);
        blueBase.receiveShadow = true;
        this.scene.add(blueBase);

        // Red Base (Top Right)
        const redBase = new THREE.Mesh(baseGeo, redBaseMat);
        redBase.position.set(165, 0.1, -165);
        redBase.receiveShadow = true;
        this.scene.add(redBase);

        // Nexus
        this.createNexus(-165, 165, 'blue');
        this.createNexus(165, -165, 'red');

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
        // Offset distance from lane center
        const offset = 14;
        const diagOffset = 10; // approx 14 / sqrt(2)

        // Blue Team (Bottom Left)
        // Mid Lane - Offset to Top-Right side (+x, +z relative to lane? No, perpendicular)
        // Lane dir: (+1, -1). Perp: (+1, +1).
        this.createTower(-112 + diagOffset, 112 + diagOffset, 'blue'); // Inhibitor
        this.createTower(-60 + diagOffset, 60 + diagOffset, 'blue');   // Inner
        // this.createTower(-15 + diagOffset, 15 + diagOffset, 'blue');   // Outer (Removed to prevent center clash)

        // Top Lane - Offset to Right (+x)
        this.createTower(-165 + offset, 90, 'blue'); // Inhibitor
        this.createTower(-165 + offset, 0, 'blue');   // Inner
        this.createTower(-165 + offset, -75, 'blue'); // Outer

        // Bot Lane - Offset to Top (-z)
        this.createTower(-90, 165 - offset, 'blue'); // Inhibitor
        this.createTower(0, 165 - offset, 'blue');    // Inner
        this.createTower(75, 165 - offset, 'blue');  // Outer

        // Nexus Towers (Gate)
        this.createTower(-130, 150, 'blue');
        this.createTower(-150, 130, 'blue');

        // Red Team (Top Right)
        // Mid Lane - Offset to Bot-Left side (-x, -z) to match? Or same side?
        // Let's keep them on the "North" side of the lane (Top-Right side).
        // So same offset (+1, +1).
        this.createTower(112 + diagOffset, -112 + diagOffset, 'red'); // Inhibitor
        this.createTower(60 + diagOffset, -60 + diagOffset, 'red');   // Inner
        // this.createTower(15 + diagOffset, -15 + diagOffset, 'red');   // Outer (Removed to prevent center clash)

        // Top Lane - Offset to Right (+x) (Inner side)
        // Wait, Red Top is on the Left of the map? No, Red is Top-Right.
        // Red "Top" lane path goes from Red Base (165, -165) to Top-Left (-165, -165).
        // So it's the Top Strip.
        // Offset to Bottom (+z) (Inner side)
        this.createTower(90, -165 + offset, 'red'); // Inhibitor
        this.createTower(0, -165 + offset, 'red');   // Inner
        this.createTower(-75, -165 + offset, 'red'); // Outer

        // Bot Lane - Red Bot path goes from Red Base to Bot-Right (165, 165).
        // So it's the Right Strip.
        // Offset to Left (-x) (Inner side)
        this.createTower(165 - offset, -90, 'red'); // Inhibitor
        this.createTower(165 - offset, 0, 'red');    // Inner
        this.createTower(165 - offset, 75, 'red');  // Outer

        // Nexus Towers
        this.createTower(130, -150, 'red');
        this.createTower(150, -130, 'red');
    }

    createDiamondObstacle(x, z, size) {
        const geo = new THREE.BoxGeometry(size, 15, size);
        const mat = new THREE.MeshStandardMaterial({ color: 0x151515 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, 7.5, z);
        mesh.rotation.y = Math.PI / 4; // Diamond
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        const box = new THREE.Box3().setFromObject(mesh);
        this.obstacles.push(box);
    }

    createTower(x, z, team) {
        const tower = new Tower(this.scene, new THREE.Vector3(x, 0, z), team);
        this.towers.push(tower);
        // Do NOT add to this.obstacles (walls). 
        // We handle tower collision separately for team filtering.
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

    getWalls() {
        return this.obstacles; // Renamed conceptually to walls, but keeping prop name for now
    }

    getObstacles() {
        return this.getWalls();
    }
}
