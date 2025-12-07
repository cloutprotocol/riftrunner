import * as THREE from 'three';

export class Map {
    constructor(scene) {
        this.scene = scene;
        this.obstacles = [];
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
        this.createLane(0, 0, 200, 20, 0x556655); // Mid
        this.createLane(0, 0, 250, 20, 0x556655, Math.PI / 4); // Top-Right / Bot-Left diagonal? No, simple straight lanes for now or approximate.
        // Let's follow the PRD: Top (BL to TR), Mid (Diagonal?), Bot (TL to BR).
        // Actually PRD says:
        // Top: BL to TR (diagonal)
        // Mid: Center (diagonal?)
        // Bot: TL to BR (diagonal)
        // Wait, standard MOBA is:
        // Mid: BL to TR (diagonal)
        // Top: Left and Top edges
        // Bot: Bottom and Right edges
        // PRD says: "Top lane: corridor from bottom-left to top-right edge" -> That's usually Mid in Dota/LoL? No, Mid is the shortest.
        // Let's stick to a simplified representation.
        // Mid: Straight line Z axis? Or Diagonal?
        // Let's make:
        // Mid: Z axis (0,0)
        // Top: Left (-X) and Top (-Z)
        // Bot: Right (+X) and Bottom (+Z)

        // Actually, let's just make 3 distinct paths for simplicity as requested "approximating Summoner's Rift".
        // Mid Lane: Straight line along X=Z (Diagonal)
        // Top Lane: Curve or L-shape?
        // Let's keep it simple:
        // Ground is 200x200.
        // Mid: Diagonal from (-90, -90) to (90, 90).
        // Top: (-90, -90) -> (-90, 90) -> (90, 90).
        // Bot: (-90, -90) -> (90, -90) -> (90, 90).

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
        // We need to block the areas between lanes.
        // 4 main jungle quadrants.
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
