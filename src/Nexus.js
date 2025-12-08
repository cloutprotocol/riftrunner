import * as THREE from 'three';
import { createStats, applyDamage } from './Unit.js';
import { Balance } from './Balance.js';
import { HealthBar } from './HealthBar.js';

export class Nexus {
    constructor(scene, position, team, game) {
        this.scene = scene;
        this.position = position;
        this.team = team;
        this.game = game;
        this.isNexus = true;

        // Stats
        this.stats = createStats(5000, 0, 0, 0, 0, 0); // 5000 HP, No attack

        this.group = new THREE.Group();
        this.group.position.copy(position);
        this.scene.add(this.group);
        this.xpValue = Balance.xp.perNexus;
        this.goldValue = Balance.gold.nexus;

        // Visuals (Glassy Monolith)
        const geometry = new THREE.BoxGeometry(8, 8, 8);
        const color = team === 'blue' ? 0x0088ff : 0xff4400;
        const material = new THREE.MeshStandardMaterial({
            color: color,
            roughness: 0.2,
            metalness: 0.0, // No metal to ensure color visibility
            emissive: color,
            emissiveIntensity: 2.0, // Glow brighter
            transparent: true,
            opacity: 0.9
        });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.position.y = 4;
        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;
        this.mesh.layers.enable(1); // Bloom
        this.group.add(this.mesh);

        // Outline
        const edges = new THREE.EdgesGeometry(geometry);
        const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 }));
        this.mesh.add(line);

        // Rotating Rings
        const ringGeo = new THREE.TorusGeometry(6, 0.5, 16, 100);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        this.ring1 = new THREE.Mesh(ringGeo, ringMat);
        this.ring1.position.y = 4;
        this.group.add(this.ring1);

        this.ring2 = new THREE.Mesh(ringGeo, ringMat);
        this.ring2.position.y = 4;
        this.ring2.rotation.x = Math.PI / 2;
        this.group.add(this.ring2);

        // Collider
        this.collider = new THREE.Box3().setFromObject(this.group);

        // Health Bar
        this.healthBar = new HealthBar(this.group, {
            width: 5,
            height: 0.3,
            yOffset: 12.0,
            show: true, // Always show
            team: this.team,
            maxHp: this.stats.maxHp
        });
        this.game.registerHoverable(this, this.group);
    }

    update(delta) {
        if (this.stats.dead) return;

        // Rotate rings
        this.ring1.rotation.x += delta * 0.5;
        this.ring1.rotation.y += delta * 0.3;
        this.ring2.rotation.x += delta * 0.3;
        this.ring2.rotation.z += delta * 0.5;

        // Update HP bar
        this.healthBar.updateHealth(this.stats.hp, this.stats.maxHp);
        this.healthBar.update(this.game.camera.instance);
    }

    takeDamage(amount, type = 'physical') {
        const dealt = applyDamage(this.stats, amount, type);
        if (this.stats.dead) {
            this.destroy();
            this.game.gameOver(this.team === 'blue' ? 'red' : 'blue');
        }
        return dealt;
    }

    destroy() {
        this.group.visible = false;
        // Explosion VFX?
        if (this.game.vfx) {
            this.game.vfx.createExplosion(this.position, this.team === 'blue' ? 0x0000ff : 0xff0000);
        }
    }
}
