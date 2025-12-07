import * as THREE from 'three';
import { Projectile } from './Projectile.js';
import { createStats, applyDamage } from './Unit.js';
import { computeTowerStats, Balance } from './Balance.js';
import { HealthBar } from './HealthBar.js';

export class Tower {
    constructor(scene, position, team) {
        this.scene = scene;
        this.position = position;
        this.team = team; // 'blue' or 'red'
        this.color = team === 'blue' ? 0x0000ff : 0xff0000;

        // Stats (scaled by game time later in update; initialize at t=0)
        this.stats = computeTowerStats('outer', 0);
        this.range = this.stats.attackRange;
        this.fireRate = 1.0 / this.stats.attackSpeed;
        this.cooldown = 0;

        this.group = new THREE.Group();
        this.group.position.copy(position);
        this.scene.add(this.group);

        this.createVisuals();

        // XP value awarded on kill (to champion source)
        this.xpValue = Balance.xp.perTower;

        // Health Bar (hidden until hover)
        this.healthBar = new HealthBar(this.group, {
            width: 4,
            height: 0.3,
            yOffset: 16.0,
            show: false,
            team: this.team,
            maxHp: this.stats.maxHp
        });

        // Aggro Laser
        const laserGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 14, 0), new THREE.Vector3(0, 14, 0)]);
        const laserMat = new THREE.LineBasicMaterial({ color: 0xff0000 });
        this.laser = new THREE.Line(laserGeo, laserMat);
        this.laser.visible = false;
        this.group.add(this.laser);

        // Collider
        this.collider = new THREE.Box3().setFromObject(this.group);

        // Range Indicator (Debug)
        // const rangeGeo = new THREE.RingGeometry(this.range - 0.5, this.range, 32);
        // const rangeMat = new THREE.MeshBasicMaterial({ color: this.color, side: THREE.DoubleSide, transparent: true, opacity: 0.2 });
        // const rangeMesh = new THREE.Mesh(rangeGeo, rangeMat);
        // rangeMesh.rotation.x = -Math.PI / 2;
        // rangeMesh.position.y = 0.5;
        // this.group.add(rangeMesh);
    }

    update(delta, champion, game) {
        if (this.stats.dead) return; // Tower destroyed?

        // Optional: scale towers over time while preserving HP ratio
        if (game && typeof game.gameTime === 'number') {
            const currentPct = this.stats.hp / this.stats.maxHp;
            const newStats = computeTowerStats('outer', game.gameTime);
            // Preserve current HP percentage when scaling
            newStats.hp = Math.max(1, newStats.maxHp * currentPct);
            this.stats = newStats;
            this.range = this.stats.attackRange;
            this.fireRate = 1.0 / this.stats.attackSpeed;

            if (Math.floor(game.gameTime) % 5 === 0 && Math.random() < 0.01) {
                console.log(`Tower ${this.team} stats: HP ${this.stats.hp}/${this.stats.maxHp}, Range ${this.range}, Time ${game.gameTime}`);
            }
        } else {
            console.warn("Tower update: gameTime is missing or invalid", game?.gameTime);
        }

        if (this.cooldown > 0) this.cooldown -= delta;

        // Targeting Logic
        // Priority: 1. Enemy Minions, 2. Enemy Champion
        let target = null;

        // Check Minions
        let closestMinion = null;
        let minMinionDist = Infinity;

        if (game.minions) {
            for (const minion of game.minions) {
                if (minion.team !== this.team && !minion.stats.dead) {
                    const dist = this.position.distanceTo(minion.mesh.position);
                    if (dist <= this.range && dist < minMinionDist) {
                        minMinionDist = dist;
                        closestMinion = minion;
                    }
                }
            }
        }

        if (closestMinion) {
            target = closestMinion;
        } else {
            // Check Champion
            // Ensure champion exists, is enemy, is alive, and is in range
            if (champion && champion.mesh && champion.team !== this.team && !champion.stats?.dead) {
                const dist = this.position.distanceTo(champion.mesh.position);
                if (dist <= this.range) {
                    target = champion;
                }
            }
        }

        if (target) {
            // Target Acquired
            this.laser.visible = true;

            // Update Laser position
            const localTargetPos = (target.mesh ? target.mesh.position : target.position).clone().sub(this.position);
            const positions = this.laser.geometry.attributes.position.array;
            positions[3] = localTargetPos.x;
            positions[4] = localTargetPos.y;
            positions[5] = localTargetPos.z;
            this.laser.geometry.attributes.position.needsUpdate = true;

            // Fire
            if (this.cooldown <= 0) {
                this.fire(target, game);
                this.cooldown = this.fireRate;
            }
        } else {
            this.laser.visible = false;
        }

        // Update health bar
        this.healthBar.updateHealth(this.stats.hp, this.stats.maxHp);
        this.healthBar.update(game.camera.instance);
    }

    fire(target, game) {
        const startPos = this.position.clone().add(new THREE.Vector3(0, 14, 0));
        const direction = new THREE.Vector3().subVectors(target.mesh.position, startPos).normalize();

        const projectile = new Projectile(
            this.scene,
            startPos,
            direction,
            40, // Range (slightly more than aggro to chase)
            15, // Speed (Slow)
            this.color,
            target // Homing target (Unit)
        );
        // Hack: Attach stats to projectile for damage calculation on hit?
        // Or handle damage here? Projectile.js handles hit logic currently.
        // Let's add damage to projectile.
        projectile.damage = this.stats.attackDamage;
        projectile.source = this;

        game.addProjectile(projectile);
    }

    createVisuals() {
        // Base
        const baseGeo = new THREE.CylinderGeometry(3, 4, 10, 8);
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x444444 });
        const base = new THREE.Mesh(baseGeo, baseMat);
        base.position.y = 5;
        base.castShadow = true;
        base.receiveShadow = true;
        this.group.add(base);

        // Crystal (Head)
        const crystalGeo = new THREE.OctahedronGeometry(2);
        const crystalMat = new THREE.MeshStandardMaterial({ color: this.color, emissive: this.color, emissiveIntensity: 0.5 });
        this.crystal = new THREE.Mesh(crystalGeo, crystalMat);
        this.crystal.position.y = 14;
        this.crystal.castShadow = true;
        this.group.add(this.crystal);

        // Armor Plates (5 around the base)
        this.plates = [];
        const plateGeo = new THREE.BoxGeometry(2, 6, 0.5);
        const plateMat = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.8, roughness: 0.2 });

        for (let i = 0; i < 5; i++) {
            const angle = (i / 5) * Math.PI * 2;
            const radius = 4.5;

            const plate = new THREE.Mesh(plateGeo, plateMat);

            // Position
            plate.position.x = Math.cos(angle) * radius;
            plate.position.z = Math.sin(angle) * radius;
            plate.position.y = 5;

            // Rotation: Face outward
            plate.rotation.y = -angle + Math.PI / 2; // Adjust to face center or out? Face out.
            // Actually lookAt center is easier, then flip?
            plate.lookAt(0, 5, 0); // Looks at center

            plate.castShadow = true;
            plate.receiveShadow = true;

            this.group.add(plate);
            this.plates.push(plate);
        }
    }

    takeDamage(amount, type = 'physical') {
        const dealt = applyDamage(this.stats, amount, type);
        if (this.stats.dead) {
            // Destroy tower visual
            this.group.visible = false;
            // Disable collider?
        }
        return dealt;
    }
}
