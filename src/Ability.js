import * as THREE from 'three';
import { Projectile } from './Projectile.js';

export class AbilityManager {
    constructor(champion, scene) {
        this.champion = champion;
        this.scene = scene;
        this.cooldownMultiplier = 1.0; // Global modifier from items/buffs
        this.abilities = {
            q: new QAbility(champion, scene),
            w: new WAbility(champion, scene),
            e: new EAbility(champion, scene)
        };
    }

    cast(key, mousePos) {
        const ability = this.abilities[key];
        if (ability && ability.isReady()) {
            ability.activate(mousePos, this.cooldownMultiplier);
        }
    }

    update(delta) {
        // Update cooldowns
        for (const key in this.abilities) {
            this.abilities[key].update(delta);
        }
    }

    setCooldownMultiplier(multiplier) {
        this.cooldownMultiplier = Math.max(0.1, multiplier);
    }

    getCooldownMultiplier() {
        return this.cooldownMultiplier;
    }
}

class Ability {
    constructor(champion, scene, cooldown, range, color) {
        this.champion = champion;
        this.scene = scene;
        this.maxCooldown = cooldown;
        this.currentCooldown = 0;
        this.range = range;
        this.color = color;
    }

    isReady() {
        return this.currentCooldown <= 0;
    }

    activate(mousePos, cooldownMultiplier = 1.0) {
        this.currentCooldown = this.maxCooldown * cooldownMultiplier;
        this.onActivate(mousePos);
    }

    update(delta) {
        if (this.currentCooldown > 0) {
            this.currentCooldown -= delta;
        }
        this.onUpdate(delta);
    }

    onActivate(mousePos) { }
    onUpdate(delta) { }
}

// Q: Projectile
class QAbility extends Ability {
    constructor(champion, scene) {
        super(champion, scene, 2.0, 25, 0x00ffff); // 2s CD, 25 range, Cyan
        this.recoilTime = 0;
    }

    onActivate(mousePos) {
        // Calculate direction from player to mouse
        let direction;
        if (mousePos) {
            direction = new THREE.Vector3().subVectors(mousePos, this.champion.mesh.position);
            direction.y = 0;
        } else {
            direction = new THREE.Vector3(0, 0, 1).applyQuaternion(this.champion.mesh.quaternion);
        }

        const projectile = new Projectile(
            this.scene,
            this.champion.mesh.position,
            direction,
            this.range,
            40, // Speed
            this.color
        );
        // Need access to game instance. Champion has scene, but maybe we should pass game to ability manager?
        // Or just access via global? No.
        // Let's assume champion has reference to game? It doesn't yet.
        // Let's add game reference to Champion or pass it down.
        // Actually, let's just use a hack for now or fix architecture.
        // Better: Pass game to AbilityManager constructor.
        // But for now, let's see... Champion is created in Game.
        // Let's add this.game = game to Champion?
        // Wait, I can't easily change Champion constructor signature everywhere without checking.
        // In Game.js: this.champion = new Champion(this.scene);
        // I can change it to new Champion(this.scene, this);
        // Let's do that.

        // Assuming Champion has this.game:
        this.champion.game.addProjectile(projectile);

        // Trigger Recoil Animation
        this.recoilTime = 0.2; // 200ms recoil
    }

    onUpdate(delta) {
        if (this.recoilTime > 0) {
            this.recoilTime -= delta;
            // Simple squash/stretch
            if (this.recoilTime > 0.1) {
                // Squash
                this.champion.mesh.scale.set(1.2, 0.8, 1.2);
            } else {
                // Stretch return
                this.champion.mesh.scale.set(0.9, 1.1, 0.9);
            }

            if (this.recoilTime <= 0) {
                this.champion.mesh.scale.set(1, 1, 1);
            }
        }
    }
}

// W: Charging Ring
class WAbility extends Ability {
    constructor(champion, scene) {
        super(champion, scene, 5.0, 15, 0xff00ff); // 5s CD, 15 range, Magenta
        this.activeTime = 0;

        // Visual Ring
        const geo = new THREE.RingGeometry(14, 15, 32);
        const mat = new THREE.MeshBasicMaterial({ color: this.color, side: THREE.DoubleSide, transparent: true, opacity: 0.0 });
        this.ringMesh = new THREE.Mesh(geo, mat);
        this.ringMesh.rotation.x = -Math.PI / 2;
        this.ringMesh.visible = false;
        this.scene.add(this.ringMesh);
    }

    onActivate(mousePos) {
        this.activeTime = 1.0; // Charge for 1 second
        this.ringMesh.visible = true;
        this.ringMesh.material.opacity = 0.8;
        this.ringMesh.scale.set(0.1, 0.1, 0.1);

        // Change Model Color
        this.champion.mesh.material.color.setHex(0xff00ff);
    }

    onUpdate(delta) {
        if (this.activeTime > 0) {
            this.activeTime -= delta;

            // Expand animation
            const progress = 1.0 - this.activeTime; // 0 to 1
            this.ringMesh.scale.set(progress, progress, progress);
            this.ringMesh.position.copy(this.champion.mesh.position);
            this.ringMesh.position.y = 0.1;

            if (this.activeTime <= 0) {
                this.ringMesh.visible = false;
                // Revert Color
                this.champion.mesh.material.color.setHex(0xffff00);
            }
        }
    }
}

// E: Vanish + Speed Up
class EAbility extends Ability {
    constructor(champion, scene) {
        super(champion, scene, 10.0, 0, 0x0000ff); // 10s CD, Blue
        this.duration = 3.0;
        this.timeLeft = 0;
        this.originalOpacity = 1.0;
    }

    onActivate(mousePos) {
        this.timeLeft = this.duration;
        this.champion.speed *= 1.5; // 50% Speed boost

        // Make transparent
        this.champion.mesh.material.transparent = true;
        this.champion.mesh.material.opacity = 0.3;
        this.champion.mesh.material.needsUpdate = true;
    }

    onUpdate(delta) {
        if (this.timeLeft > 0) {
            this.timeLeft -= delta;
            if (this.timeLeft <= 0) {
                // Revert
                this.champion.speed /= 1.5;
                this.champion.mesh.material.opacity = 1.0;
                this.champion.mesh.material.transparent = false;
                this.champion.mesh.material.needsUpdate = true;
            }
        }
    }
}
