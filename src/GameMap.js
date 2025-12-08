import * as THREE from 'three';
import { Tower } from './Tower.js';
import { Nexus } from './Nexus.js';
import { MapTheme } from './MapTheme.js';

export class GameMap {
    constructor(scene, game) {
        this.scene = scene;
        this.game = game; // Need game for Nexus
        this.obstacles = [];
        this.towers = [];
        this.nexuses = [];
        this.traffic = null; // filled in createTraffic
        this.billboards = [];
        this.createMap();
        this.chase = null; // police chase vehicles
        this.streetLights = null; // ring street lights for chase visibility
    }

    createMap() {
        // Ground Plane (375x375) - Floating Board Look
        const groundGeo = new THREE.BoxGeometry(375, 375, 5); // Add thickness
        this.ground = new THREE.Mesh(groundGeo, MapTheme.materials.ground);
        this.ground.rotation.x = -Math.PI / 2;
        this.ground.position.y = -2.5; // Top surface at 0
        this.ground.receiveShadow = true;
        this.scene.add(this.ground);

        // Lane Material - High Contrast
        const laneMat = MapTheme.materials.lane;

        // Mid Lane (Diagonal)
        const midGeo = new THREE.PlaneGeometry(460, 14); // Shortened from 525 to prevent clipping through bases
        const midLane = new THREE.Mesh(midGeo, laneMat);
        midLane.rotation.x = -Math.PI / 2;
        midLane.rotation.z = -Math.PI / 4;
        midLane.position.y = 0.3; // Raised to 0.3
        midLane.receiveShadow = true;
        this.scene.add(midLane);

        // Top Lane (Left + Top)
        // Left Strip
        const leftGeo = new THREE.PlaneGeometry(14, 330);
        const leftLane = new THREE.Mesh(leftGeo, laneMat);
        leftLane.rotation.x = -Math.PI / 2;
        leftLane.position.set(-165, 0.3, 0);
        leftLane.receiveShadow = true;
        this.scene.add(leftLane);

        // Top Strip
        const topGeo = new THREE.PlaneGeometry(330, 14);
        const topLane = new THREE.Mesh(topGeo, laneMat);
        topLane.rotation.x = -Math.PI / 2;
        topLane.position.set(0, 0.3, -165);
        topLane.receiveShadow = true;
        this.scene.add(topLane);

        // Bot Lane (Bottom + Right)
        // Bottom Strip
        const botGeo = new THREE.PlaneGeometry(330, 14);
        const botLane = new THREE.Mesh(botGeo, laneMat);
        botLane.rotation.x = -Math.PI / 2;
        botLane.position.set(0, 0.3, 165);
        botLane.receiveShadow = true;
        this.scene.add(botLane);

        // Right Strip
        const rightGeo = new THREE.PlaneGeometry(14, 330);
        const rightLane = new THREE.Mesh(rightGeo, laneMat);
        rightLane.rotation.x = -Math.PI / 2;
        rightLane.position.set(165, 0.3, 0);
        rightLane.receiveShadow = true;
        this.scene.add(rightLane);

        // River (Diagonal crossing Mid)
        const riverGeo = new THREE.PlaneGeometry(600, 24);
        const river = new THREE.Mesh(riverGeo, MapTheme.materials.river);
        river.rotation.x = -Math.PI / 2;
        river.rotation.z = Math.PI / 4;
        river.position.y = 0.1; // River at 0.1, Lanes at 0.3
        river.receiveShadow = true;
        this.scene.add(river);

        this.createWalls();

        // Jungle Buildings (Obstacles)
        this.createJungleObstacles();

        // Removed manual Diamond Obstacles
        // Q1 (Top-Left)
        // this.createDiamondObstacle(-75, -75, 50); ...

        // Bases (Platforms)
        const baseGeo = new THREE.BoxGeometry(45, 0.2, 45);

        // Blue Base (Bottom Left)
        const blueBase = new THREE.Mesh(baseGeo, MapTheme.materials.blueBase);
        blueBase.position.set(-165, 0.35, 165); // Raised to 0.35
        blueBase.receiveShadow = true;
        this.scene.add(blueBase);

        // Red Base (Top Right)
        const redBase = new THREE.Mesh(baseGeo, MapTheme.materials.redBase);
        redBase.position.set(165, 0.35, -165); // Raised to 0.35
        redBase.receiveShadow = true;
        this.scene.add(redBase);

        // Nexus
        this.createNexus(-165, 165, 'blue');
        this.createNexus(165, -165, 'red');

        // Base Area Lights (Replicating BPCEM Example)
        const width = 100;
        const height = 100;
        const intensity = 5.0;

        // Blue Base Light
        const blueRectLight = new THREE.RectAreaLight(0x0088ff, intensity, width, height);
        blueRectLight.position.set(-165, 20, 165);
        blueRectLight.lookAt(0, 0, 0);
        this.scene.add(blueRectLight);
        // const blueRectLightHelper = new RectAreaLightHelper(blueRectLight);
        // blueRectLight.add(blueRectLightHelper);

        // Red Base Light
        const redRectLight = new THREE.RectAreaLight(0xff4400, intensity, width, height);
        redRectLight.position.set(165, 20, -165);
        redRectLight.lookAt(0, 0, 0);
        this.scene.add(redRectLight);
        // const redRectLightHelper = new RectAreaLightHelper(redRectLight);
        // redRectLight.add(redRectLightHelper);

        // Towers
        this.createTowers();

        // Background Buildings (Cityscape)
        this.createBackgroundBuildings();
        this.createBillboards();
        this.createTraffic();
    }

    createBackgroundBuildings() {
        const count = 800;
        const geometry = new THREE.BoxGeometry(10, 1, 10);
        // Move pivot to bottom so scaling Y grows up
        geometry.translate(0, 0.5, 0);

        const material = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: MapTheme.materials.wall.map, // Use the shared tech texture
            bumpMap: MapTheme.materials.wall.bumpMap,
            bumpScale: 0.5,
            roughness: 0.2,
            metalness: 0.8,
            flatShading: false
        });

        const mesh = new THREE.InstancedMesh(geometry, material, count);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // Static is fine too but Dynamic allows updates

        const dummy = new THREE.Object3D();
        const color = new THREE.Color();

        for (let i = 0; i < count; i++) {
            // Random position in a ring outside the map
            const angle = Math.random() * Math.PI * 2;
            const radius = 220 + Math.random() * 300; // 220 to 520

            dummy.position.x = Math.cos(angle) * radius;
            dummy.position.z = Math.sin(angle) * radius;

            // Height variation
            const height = 20 + Math.random() * 80;
            dummy.scale.set(1 + Math.random() * 2, height, 1 + Math.random() * 2);

            // Y position: Start below and rise up, or just sit on a theoretical "floor" far below?
            // Let's make them float at various heights or sit on a plane y=-50
            dummy.position.y = -50;

            dummy.rotation.y = Math.random() * Math.PI;

            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);

            // Random Dark Color
            const gray = 0.05 + Math.random() * 0.1;
            color.setRGB(gray, gray, gray + 0.1); // Bluish tint
            mesh.setColorAt(i, color);
        }

        mesh.instanceColor.needsUpdate = true;
        mesh.receiveShadow = true;
        // mesh.castShadow = true; // Too expensive for 800 buildings? Maybe.
        this.scene.add(mesh);
    }

    createNexus(x, z, team) {
        const nexus = new Nexus(this.scene, new THREE.Vector3(x, 0, z), team, this.game);
        this.nexuses.push(nexus);
        this.obstacles.push(nexus.collider);
        if (this.game && this.game.registerHoverable) {
            this.game.registerHoverable(nexus, nexus.group);
        }

        // Add RectAreaLights for Glow
        const color = team === 'blue' ? 0x0088ff : 0xff4400;
        const intensity = 5.0;
        const width = 10;
        const height = 10;

        // 4 Lights facing outward from center
        const offsets = [
            { x: 10, z: 0, ry: -Math.PI / 2 },
            { x: -10, z: 0, ry: Math.PI / 2 },
            { x: 0, z: 10, ry: Math.PI },
            { x: 0, z: -10, ry: 0 }
        ];

        offsets.forEach(off => {
            const rectLight = new THREE.RectAreaLight(color, intensity, width, height);
            rectLight.position.set(x + off.x, 5, z + off.z);
            rectLight.rotation.y = off.ry;
            // Look away from center
            rectLight.layers.enable(1); // Bloom
            this.scene.add(rectLight);
            // Optional: Helper
            // const rectLightHelper = new THREE.RectAreaLightHelper( rectLight );
            // this.scene.add( rectLightHelper );
        });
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

        // Nexus Towers (Gate) — inner-most turrets get missile ability
        this.createTower(-130, 150, 'blue', 'nexus');
        this.createTower(-150, 130, 'blue', 'nexus');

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

        // Nexus Towers — missile ability
        this.createTower(130, -150, 'red', 'nexus');
        this.createTower(150, -130, 'red', 'nexus');
    }

    createWalls() {
        // Outer boundary walls (375x375 map)
        const wallHeight = 10; // Lowered from 30
        const wallThickness = 10;
        const mapSize = 375;

        // Matte Wall Material (Flat styling, Darker)
        const wallMat = new THREE.MeshStandardMaterial({
            color: 0x001133, // Darker blue
            roughness: 1.0, // Matte
            metalness: 0.0,
            transparent: true,
            opacity: 0.8, // Less transparent
            side: THREE.DoubleSide,
            flatShading: true
        });

        // Top wall
        this.createObstacle(
            new THREE.BoxGeometry(mapSize + wallThickness * 2, wallHeight, wallThickness),
            0, wallHeight / 2, -(mapSize / 2 + wallThickness / 2),
            wallMat
        );
        // Top Wall Cap (Two-tone)
        this.createVisual(
            new THREE.BoxGeometry(mapSize + wallThickness * 2, 1, wallThickness + 2),
            0, wallHeight + 0.5, -(mapSize / 2 + wallThickness / 2),
            new THREE.MeshStandardMaterial({ color: 0x000511, roughness: 1.0, metalness: 0.0 })
        );

        // Bottom wall
        this.createObstacle(
            new THREE.BoxGeometry(mapSize + wallThickness * 2, wallHeight, wallThickness),
            0, wallHeight / 2, (mapSize / 2 + wallThickness / 2),
            wallMat
        );
        // Bottom Wall Cap
        this.createVisual(
            new THREE.BoxGeometry(mapSize + wallThickness * 2, 1, wallThickness + 2),
            0, wallHeight + 0.5, (mapSize / 2 + wallThickness / 2),
            new THREE.MeshStandardMaterial({ color: 0x000511, roughness: 1.0, metalness: 0.0 })
        );

        // Left wall (Shortened)
        this.createObstacle(
            new THREE.BoxGeometry(wallThickness, wallHeight, mapSize - 0.2),
            -(mapSize / 2 + wallThickness / 2), wallHeight / 2, 0,
            wallMat
        );
        // Left Wall Cap
        this.createVisual(
            new THREE.BoxGeometry(wallThickness + 2, 1, mapSize - 0.2),
            -(mapSize / 2 + wallThickness / 2), wallHeight + 0.5, 0,
            new THREE.MeshStandardMaterial({ color: 0x000511, roughness: 1.0, metalness: 0.0 })
        );

        // Right wall (Shortened)
        this.createObstacle(
            new THREE.BoxGeometry(wallThickness, wallHeight, mapSize - 0.2),
            (mapSize / 2 + wallThickness / 2), wallHeight / 2, 0,
            wallMat
        );
        // Right Wall Cap
        this.createVisual(
            new THREE.BoxGeometry(wallThickness + 2, 1, mapSize - 0.2),
            (mapSize / 2 + wallThickness / 2), wallHeight + 0.5, 0,
            new THREE.MeshStandardMaterial({ color: 0x000511, roughness: 1.0, metalness: 0.0 })
        );
    }

    createDiamondObstacle(x, z, size) {
        const geo = new THREE.BoxGeometry(size, 15, size);
        const mat = MapTheme.materials.wall;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, 7.5, z);
        mesh.rotation.y = Math.PI / 4; // Diamond
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        const box = new THREE.Box3().setFromObject(mesh);
        this.obstacles.push(box);
    }

    createTower(x, z, team, role = null) {
        const tower = new Tower(this.scene, new THREE.Vector3(x, 0, z), team, { role });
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
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        const box = new THREE.Box3().setFromObject(mesh);
        this.obstacles.push(box);
    }

    createVisual(geometry, x, y, z, material) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
    }

    createJungleObstacles() {
        const count = 100;
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        geometry.translate(0, 0.5, 0); // Pivot at bottom
        const material = new THREE.MeshStandardMaterial({
            color: 0xffffff, // White for tinting
            roughness: 0.1,
            metalness: 0.6,
            flatShading: true
        });

        const mesh = new THREE.InstancedMesh(geometry, material, count);
        const dummy = new THREE.Object3D();
        const color = new THREE.Color();

        // Quadrant centers
        const centers = [
            { x: -90, z: -90 }, // Top Left
            { x: 90, z: -90 },  // Top Right (Wait, Top Right is Red Base side? No, Red Base is 165, -165. Top Right quadrant is valid jungle)
            { x: -90, z: 90 },  // Bot Left
            { x: 90, z: 90 }    // Bot Right
        ];

        let idx = 0;
        centers.forEach(center => {
            for (let i = 0; i < 25; i++) {
                if (idx >= count) break;

                // Random pos around center
                const ox = (Math.random() - 0.5) * 100;
                const oz = (Math.random() - 0.5) * 100;
                const x = center.x + ox;
                const z = center.z + oz;

                // Avoid main lanes (Simple checks)
                // Mid Lane: |x - z| < width? No, x+z approx 0?
                // Mid lane is x = -z (TopLeft to BotRight? No, Mid is BotLeft to TopRight? 
                // Let's check createMap: midLane rot z = -PI/4. 
                // Points: (-165, 165) is Blue Base. (165, -165) is Red Base.
                // So Mid Lane connects (-165, 165) and (165, -165).
                // Equation: z = -x.
                // Distance from x+z=0.
                if (Math.abs(x + z) < 30) continue; // Too close to Mid Lane

                // River: z = x. (TopLeft to BotRight).
                // Equation: z = x.
                // Distance from x-z=0.
                if (Math.abs(x - z) < 30) continue; // Too close to River

                // Base proximity (Keep inside map)
                if (x * x + z * z > 140 * 140) continue;

                // Nexus Protection (Safe Zone)
                const distToBlueNexus = Math.sqrt(Math.pow(x - (-165), 2) + Math.pow(z - 165, 2));
                const distToRedNexus = Math.sqrt(Math.pow(x - 165, 2) + Math.pow(z - (-165), 2));
                if (distToBlueNexus < 40 || distToRedNexus < 40) continue;

                dummy.position.set(x, 0, z);
                const w = 10 + Math.random() * 15;
                const h = 15 + Math.random() * 25;
                const d = 10 + Math.random() * 15;
                dummy.scale.set(w, h, d);
                dummy.rotation.y = Math.random() * Math.PI * 0.5;
                dummy.updateMatrix();
                mesh.setMatrixAt(idx, dummy.matrix);

                // Random Color
                const r = Math.random();
                if (r > 0.7) color.setHex(0x001a33); // Dark Blue
                else if (r > 0.4) color.setHex(0x002244); // Lighter Blue
                else color.setHex(0x000a1a); // Blackish
                mesh.setColorAt(idx, color);

                idx++;

                // Collision Box
                // Approximate box for collision (AABB)
                // Since rotated, AABB might be larger.
                // For simplicity, create a Box3 that covers the rotated volume roughly
                const maxDim = Math.max(w, d) * 1.0; // Margin
                const colBox = new THREE.Box3();
                colBox.min.set(x - maxDim / 2, 0, z - maxDim / 2);
                colBox.max.set(x + maxDim / 2, h, z + maxDim / 2);
                this.obstacles.push(colBox);
            }
        });

        mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
    }

    createBillboards() {
        const geometry = new THREE.PlaneGeometry(80, 40); // Giant

        // Procedural texture driven by drawBillboard()
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        const tex = new THREE.CanvasTexture(canvas);
        const mat = new THREE.MeshBasicMaterial({
            map: tex,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 1.0
        });

        const mesh = new THREE.Mesh(geometry, mat);

        // Position: High up, North side
        mesh.position.set(0, 120, -350);
        mesh.lookAt(0, 60, 0);
        mesh.layers.enable(1); // Bloom
        this.scene.add(mesh);
        this.billboards.push(mesh);

        // Billboard state & initial draw
        this._billboard = { mesh, canvas, ctx, texture: tex, t: 0, blue: 0, red: 0, _acc: 0 };
        this.drawBillboard(0);
    }

    drawBillboard(time = 0) {
        if (!this._billboard) return;
        const { canvas, ctx, texture, blue, red } = this._billboard;
        const W = canvas.width, H = canvas.height;
        ctx.clearRect(0, 0, W, H);

        // Dark base
        const bgGrad = ctx.createLinearGradient(0, 0, W, 0);
        bgGrad.addColorStop(0.0, '#082235');
        bgGrad.addColorStop(0.5, '#0a0f16');
        bgGrad.addColorStop(1.0, '#350b0b');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        // Moving stripes red/blue
        const stripeW = 20; const speed = 60; const offB = (time * speed) % (stripeW * 2);
        // Left (blue)
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W / 2, H); ctx.clip();
        for (let x = -W; x < W; x += stripeW * 2) {
            ctx.fillStyle = 'rgba(40,150,255,0.25)';
            ctx.beginPath();
            ctx.moveTo(x + offB, 0); ctx.lineTo(x + offB + stripeW, 0);
            ctx.lineTo(x + offB + stripeW + 50, H); ctx.lineTo(x + offB + 50, H); ctx.fill();
        }
        ctx.restore();
        // Right (red)
        const offR = ((-time) * speed) % (stripeW * 2);
        ctx.save(); ctx.beginPath(); ctx.rect(W / 2, 0, W / 2, H); ctx.clip();
        for (let x = -W; x < W; x += stripeW * 2) {
            ctx.fillStyle = 'rgba(255,60,60,0.25)';
            ctx.beginPath();
            ctx.moveTo(x + offR, 0); ctx.lineTo(x + offR + stripeW, 0);
            ctx.lineTo(x + offR + stripeW + 50, H); ctx.lineTo(x + offR + 50, H); ctx.fill();
        }
        ctx.restore();

        // Title
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 10;
        ctx.font = '900 64px sans-serif'; ctx.fillStyle = '#ffffff';
        ctx.fillText('RIFT RUNNERS', W / 2, 96);
        ctx.shadowBlur = 0;

        // Scoreboard box
        const boxW = 220, boxH = 70, boxX = (W - boxW) / 2, boxY = H - boxH - 28;
        ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(boxX, boxY, boxW, boxH);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3; ctx.strokeRect(boxX, boxY, boxW, boxH);

        // Scores
        const fmt = (n) => String(Math.max(0, Math.min(99, n))).padStart(2, '0');
        ctx.font = '900 48px monospace';
        ctx.fillStyle = '#2aa0ff'; ctx.fillText(fmt(blue), W / 2 - 40, boxY + 50);
        ctx.fillStyle = '#ff3b3b'; ctx.fillText(fmt(red), W / 2 + 40, boxY + 50);
        ctx.fillStyle = '#ffffff'; ctx.font = '900 32px monospace'; ctx.fillText('-', W / 2, boxY + 48);

        texture.needsUpdate = true;
    }

    setBillboardScore(blue, red) {
        if (!this._billboard) return;
        this._billboard.blue = blue | 0;
        this._billboard.red = red | 0;
        this.drawBillboard(this._billboard.t || 0);
    }

    createTraffic() {
        this.traffic = [];
        const count = 5;

        for (let i = 0; i < count; i++) {
            const group = new THREE.Group();

            // Body (Dark silhouette)
            const body = new THREE.Mesh(
                new THREE.BoxGeometry(4, 2, 8),
                new THREE.MeshStandardMaterial({ color: 0x080808, metalness: 0.8, roughness: 0.4, emissive: 0x000000 })
            );
            group.add(body);

            // Red Tail Light (Blinking)
            const tailLight = new THREE.PointLight(0xff0000, 2, 20);
            tailLight.position.set(0, 0, -4);
            group.add(tailLight);

            const tailMesh = new THREE.Mesh(
                new THREE.SphereGeometry(0.5),
                new THREE.MeshBasicMaterial({ color: 0xff0000 })
            );
            tailMesh.position.set(0, 0, -4);
            tailMesh.layers.enable(1);
            group.add(tailMesh);

            // Searchlight (Spotlight)
            const spot = new THREE.SpotLight(0xffffff, 5, 100, 0.5, 0.5, 1);
            spot.position.set(0, -1, 3);
            spot.target.position.set(0, -20, 10);
            group.add(spot);
            group.add(spot.target);

            // Headlight (front)
            const head = new THREE.PointLight(0xaad0ff, 2.5, 35);
            head.position.set(0, 0.2, 4);
            group.add(head);
            // Nav lights (bloomed spheres)
            const navL = new THREE.Mesh(new THREE.SphereGeometry(0.25), new THREE.MeshBasicMaterial({ color: 0x00ff66 }));
            navL.position.set(-2.2, 0.3, 0);
            navL.layers.enable(1);
            group.add(navL);
            const navR = new THREE.Mesh(new THREE.SphereGeometry(0.25), new THREE.MeshBasicMaterial({ color: 0xff3366 }));
            navR.position.set(2.2, 0.3, 0);
            navR.layers.enable(1);
            group.add(navR);
            const strobe = new THREE.PointLight(0x66aaff, 3.0, 40);
            strobe.position.set(0, 1.8, 0);
            group.add(strobe);

            // Random start pos
            const angle = Math.random() * Math.PI * 2;
            const radius = 180 + Math.random() * 100;
            group.position.set(
                Math.cos(angle) * radius,
                60 + Math.random() * 40,
                Math.sin(angle) * radius
            );

            // Circular flight path
            const speed = 0.2 + Math.random() * 0.3;

            this.scene.add(group);
            this.traffic.push({ group, angle, radius, speed, height: group.position.y, scripted: false, lastPos: group.position.clone(), strobe, tailLight, head });
        }
    }

    ensureStreetLights(count = 28) {
        if (this.streetLights) return this.streetLights;
        const group = new THREE.Group();
        const radius = 240; // outer ring street
        const y = -35; // near ring floor
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            // Pole
            const pole = new THREE.Mesh(
                new THREE.CylinderGeometry(0.2, 0.2, 6, 8),
                new THREE.MeshStandardMaterial({ color: 0x202833, metalness: 0.6, roughness: 0.5 })
            );
            pole.position.set(Math.cos(a) * radius, y + 3, Math.sin(a) * radius);
            group.add(pole);
            // Lamp head
            const bulbMesh = new THREE.Mesh(
                new THREE.SphereGeometry(0.35, 12, 12),
                new THREE.MeshBasicMaterial({ color: 0xffeeaa })
            );
            bulbMesh.position.set(
                Math.cos(a) * radius,
                y + 6.2,
                Math.sin(a) * radius
            );
            bulbMesh.layers.enable(1); // bloom when post is on
            group.add(bulbMesh);
            // Light
            const lamp = new THREE.PointLight(0xffe6b3, 1.6, 32);
            lamp.position.copy(bulbMesh.position);
            group.add(lamp);
        }
        group.visible = false;
        this.scene.add(group);
        this.streetLights = group;
        return group;
    }

    setStreetLightsEnabled(enabled) {
        if (!this.streetLights) return;
        this.streetLights.visible = !!enabled;
    }

    setStreetLightsMode(mode = 'emissive') {
        if (!this.streetLights) return;
        const useLights = mode === 'lights';
        this.streetLights.traverse((obj) => {
            if (obj.isLight) {
                obj.visible = useLights;
                if (!useLights) obj.intensity = 0.0;
            }
        });
    }

    // Create police/suspect vehicles for a chase cinematic
    getOrCreateChase() {
        if (this.chase) return this.chase;
        const mkCar = (colorHex = 0x222222) => {
            const g = new THREE.Group();
            const body = new THREE.Mesh(
                new THREE.BoxGeometry(2, 1, 4),
                new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.7, roughness: 0.35, emissive: 0x000000 })
            );
            body.position.y = 0.5;
            g.add(body);
            return g;
        };
        const police = mkCar(0x0a0a12);
        // Sirens (red/blue), front headlight
        const sirenL = new THREE.PointLight(0x3366ff, 3.0, 25); sirenL.position.set(-0.6, 1.0, 0.0); police.add(sirenL);
        const sirenR = new THREE.PointLight(0xff3366, 3.0, 25); sirenR.position.set(0.6, 1.0, 0.0); police.add(sirenR);
        const head = new THREE.PointLight(0xaad0ff, 2.5, 30); head.position.set(0, 0.8, 2.2); police.add(head);

        const suspect = mkCar(0x333333);
        const tail = new THREE.PointLight(0xff2200, 2.0, 18); tail.position.set(0, 0.6, -2.2); suspect.add(tail);

        this.scene.add(police); this.scene.add(suspect);
        // Background chase state (circles outer ring)
        this.chase = {
            police,
            suspect,
            sirenL,
            sirenR,
            theta: -Math.PI * 0.75,
            radius: 260,
            speed: 0.35, // radians/sec
            y: -35
        };
        return this.chase;
    }

    removeChase() {
        if (!this.chase) return;
        const { police, suspect } = this.chase;
        try { this.scene.remove(police); } catch { }
        try { this.scene.remove(suspect); } catch { }
        this.chase = null;
    }

    // Enable/disable spotlights on traffic groups to save perf
    setTrafficSpotlightsEnabled(enabled) {
        if (!this.traffic) return;
        this.traffic.forEach(t => {
            if (!t || !t.group) return;
            t.group.traverse((obj) => {
                if (obj.isSpotLight) {
                    obj.visible = !!enabled;
                    if (obj.target) obj.target.visible = !!enabled;
                    // Optional: reduce intensity when enabling
                    if (enabled) {
                        obj.intensity = Math.min(obj.intensity, 3);
                    }
                }
            });
        });
    }

    setTrafficPointLightsEnabled(enabled) {
        if (!this.traffic) return;
        this.traffic.forEach(t => {
            if (!t) return;
            if (t.tailLight) t.tailLight.visible = !!enabled;
            if (t.head) t.head.visible = !!enabled;
            if (t.strobe) t.strobe.visible = !!enabled;
        });
    }

    update(delta) {
        // Animate Traffic
        if (this.traffic) {
            this.traffic.forEach(t => {
                if (!t.scripted) {
                    t.angle += t.speed * delta * 0.1; // Slow orbit
                    t.group.position.x = Math.cos(t.angle) * t.radius;
                    t.group.position.z = Math.sin(t.angle) * t.radius;
                    t.group.lookAt(
                        Math.cos(t.angle + 0.1) * t.radius,
                        t.height,
                        Math.sin(t.angle + 0.1) * t.radius
                    );
                }

                // Bobbing
                t.group.position.y = t.height + Math.sin(Date.now() * 0.001 + t.angle) * 5;
                // Strobe pulse if present
                if (t.strobe) {
                    const s = (Math.sin(Date.now() * 0.01 + t.angle) + 1) * 0.5; // 0..1
                    t.strobe.intensity = 1.0 + s * 3.0;
                }
                t.lastPos.copy(t.group.position);
            });
        }

        // Background police chase (optional)
        if (this.chase) {
            const c = this.chase;
            c.theta += c.speed * delta;
            const toPos = (th) => new THREE.Vector3(Math.cos(th) * c.radius, c.y, Math.sin(th) * c.radius);
            const policePos = toPos(c.theta);
            const suspectPos = toPos(c.theta + 0.04);
            const aheadPos = toPos(c.theta + 0.06);
            c.police.position.lerp(policePos, 1.0); // steady follow
            c.suspect.position.lerp(suspectPos, 1.0);
            c.police.lookAt(aheadPos);
            c.suspect.lookAt(toPos(c.theta + 0.1));
        }

        // Animate billboard background subtly
        if (this._billboard) {
            this._billboard.t = (this._billboard.t || 0) + delta;
            this._billboard._acc = (this._billboard._acc || 0) + delta;
            if (this._billboard._acc >= 1 / 30) {
                this._billboard._acc = 0;
                this.drawBillboard(this._billboard.t);
            }
        }
    }

    getWalls() {
        return this.obstacles;
    }

    getObstacles() {
        return this.getWalls();
    }
}
