import * as THREE from 'three';

const vertexShader = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = `
precision mediump float;

varying vec2 vUv;

uniform float uHealth;          // 0.0 to 1.0
uniform float uMaxHp;           // absolute max HP
uniform float uShieldHp;        // absolute shield HP (can be 0)
uniform float uIncomingDamage;  // absolute incoming damage (preview)
uniform vec3 uColor;            // team tint (ally/enemy)
uniform vec3 uBgColor;
uniform vec3 uBorderColor;

void main() {
    float border = 0.05;

    // Border
    if (vUv.x < border || vUv.x > 1.0 - border ||
        vUv.y < border || vUv.y > 1.0 - border) {
        gl_FragColor = vec4(uBorderColor, 1.0);
        return;
    }

    // Inner bar UV (0..1)
    vec2 innerUv = (vUv - border) / (1.0 - 2.0 * border);

    // Start with background
    vec4 color = vec4(uBgColor, 1.0);

    // Clamp health percent
    float p = clamp(uHealth, 0.0, 1.0);

    // --- Base HP-color gradient (green -> yellow -> red) ---
    if (innerUv.x <= p) {
        vec3 green  = vec3(0.0, 1.0, 0.0);
        vec3 yellow = vec3(1.0, 1.0, 0.0);
        vec3 red    = vec3(1.0, 0.0, 0.0);

        vec3 hpColor;
        if (p > 0.5) {
            float t = (p - 0.5) / 0.5; // 0..1
            hpColor = mix(yellow, green, t);
        } else {
            float t = p / 0.5; // 0..1
            hpColor = mix(red, yellow, t);
        }
        // Optional team tint to keep ally/enemy feel
        vec3 barColor = mix(hpColor, uColor, 0.4);
        color = vec4(barColor, 1.0);
    }

    // --- Shield overlay (extends to the right of current HP) ---
    float shieldPct = (uMaxHp > 0.0) ? clamp(uShieldHp / uMaxHp, 0.0, 2.0) : 0.0;
    if (shieldPct > 0.0) {
        float left = p;
        float right = min(p + shieldPct, 1.0);
        if (innerUv.x >= left && innerUv.x <= right) {
            vec3 shieldColor = vec3(0.55, 0.75, 1.0); // light blue
            float shieldAlpha = 0.85;
            color = mix(color, vec4(shieldColor, 1.0), shieldAlpha);
        }
    }

    // --- Incoming damage preview (darken region that will be lost) ---
    float incPct = (uMaxHp > 0.0) ? clamp(uIncomingDamage / uMaxHp, 0.0, 1.0) : 0.0;
    if (incPct > 0.0) {
        float left = max(p - incPct, 0.0);
        float right = p;
        if (innerUv.x > left && innerUv.x <= right) {
            vec3 previewColor = vec3(0.35, 0.0, 0.0); // dark red overlay
            float previewAlpha = 0.6;
            color = mix(color, vec4(previewColor, 1.0), previewAlpha);
        }
    }

    // --- Segment ticks in HP space ---
    float hpPos = innerUv.x * uMaxHp;
    float segSize100  = 100.0;
    float segSize1000 = 1000.0;
    float mod100  = mod(hpPos, segSize100);
    float mod1000 = mod(hpPos, segSize1000);
    float distTo100  = min(mod100,  segSize100 - mod100);
    float distTo1000 = min(mod1000, segSize1000 - mod1000);
    float lineWidth100  = segSize100 * 0.05;   // 5 HP region around each 100 boundary
    float lineWidth1000 = segSize1000 * 0.05;  // 50 HP region around each 1000 boundary
    bool valid = (hpPos > 10.0);
    if (valid && distTo1000 < lineWidth1000 * 0.5) {
        color = vec4(0.0, 0.0, 0.0, 1.0); // thick major tick
    } else if (valid && distTo100 < lineWidth100 * 0.5) {
        color = vec4(0.0, 0.0, 0.0, 0.5); // thin minor tick
    }

    gl_FragColor = color;
}
`;

export class HealthBar {
    constructor(parent, {
        width = 3,
        height = 0.3,
        yOffset = 2,
        team = 'blue', // 'blue' (ally) or 'red' (enemy)
        maxHp = 1000,
        show = true,
    } = {}) {
        this.width = width;
        this.height = height;
        this.visible = show;

        this.group = new THREE.Group();
        this.group.position.set(0, yOffset, 0);
        this.group.visible = this.visible;
        parent.add(this.group);

        // Colors
        // LoL: Ally = Green/Blue, Enemy = Red
        // We'll use Green for Blue team (Ally perspective usually) and Red for Red team.
        // If we implement local player team check later, we can swap.
        const color = team === 'blue' ? new THREE.Color(0x00ff00) : new THREE.Color(0xff0000);
        const bgColor = new THREE.Color(0x111111);
        const borderColor = new THREE.Color(0x000000);

        const geometry = new THREE.PlaneGeometry(width, height);

        this.uniforms = {
            uHealth: { value: 1.0 },
            uMaxHp: { value: maxHp },
            uShieldHp: { value: 0.0 },
            uIncomingDamage: { value: 0.0 },
            uColor: { value: color },
            uBgColor: { value: bgColor },
            uBorderColor: { value: borderColor }
        };

        const material = new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            uniforms: this.uniforms,
            transparent: true,
            side: THREE.DoubleSide,
            side: THREE.DoubleSide,
            depthTest: false, // Always visible on top
            depthWrite: false
        });

        this.mesh = new THREE.Mesh(geometry, material);
        this.group.add(this.mesh);
    }

    setVisible(v) {
        this.visible = !!v;
        this.group.visible = this.visible;
    }

    updateHealth(current, max) {
        this.uniforms.uHealth.value = max > 0 ? (current / max) : 0.0;
        this.uniforms.uMaxHp.value = max;
    }

    // Legacy support if needed, but prefer updateHealth
    setPercent(p) {
        this.uniforms.uHealth.value = p;
    }

    update(camera) {
        if (!this.group.visible) return;
        this.group.lookAt(camera.position);
    }

    // Amount of shield in absolute HP units
    setShield(hp) {
        this.uniforms.uShieldHp.value = Math.max(0, hp || 0);
    }

    // Amount of incoming damage preview in absolute HP units
    setIncomingDamage(hp) {
        this.uniforms.uIncomingDamage.value = Math.max(0, hp || 0);
    }
}
