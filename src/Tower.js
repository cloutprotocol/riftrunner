import * as THREE from 'three';
import { Projectile } from './Projectile.js';

export class Tower {
    constructor(scene, position, team) {
        this.scene = scene;
        this.position = position;
        this.team = team; // 'blue' or 'red'
        this.color = team === 'blue' ? 0x0000ff : 0xff0000;

        this.range = 30;
        this.fireRate = 1.5; // Seconds
        this.cooldown = 0;

        this.group = new THREE.Group();
        this.group.position.copy(position);
        this.scene.add(this.group);

        this.createVisuals();

        // Aggro Laser
        const laserGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 14, 0), new THREE.Vector3(0, 14, 0)]);
        const laserMat = new THREE.LineBasicMaterial({ color: 0xff0000 });
        this.laser = new THREE.Line(laserGeo, laserMat);
        this.laser.visible = false;
        this.group.add(this.laser);

        // Collider
        this.collider = new THREE.Box3().setFromObject(this.group);
    }

    update(delta, champion, game) {
        if (this.cooldown > 0) this.cooldown -= delta;

        // Check Aggro
        if (champion.team !== this.team) {
            const dist = this.position.distanceTo(champion.mesh.position);
            if (dist <= this.range) {
                // Target Acquired
                this.laser.visible = true;

                // Update Laser position (local space)
                // Tower is at (0,0,0) in group local space? No, group is at position.
                // Laser points are local to group.
                // Start: (0, 14, 0) - Crystal height
                // End: Champion position relative to tower
                const localChampPos = champion.mesh.position.clone().sub(this.position);
                const positions = this.laser.geometry.attributes.position.array;
                positions[3] = localChampPos.x;
                positions[4] = localChampPos.y;
                positions[5] = localChampPos.z;
                this.laser.geometry.attributes.position.needsUpdate = true;

                // Fire
                if (this.cooldown <= 0) {
                    this.fire(champion, game);
                    this.cooldown = this.fireRate;
                }
            } else {
                this.laser.visible = false;
            }
        }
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
            target.mesh // Homing target
        );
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
}
